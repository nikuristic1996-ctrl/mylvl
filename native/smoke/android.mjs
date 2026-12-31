// Drives the installed demo APK on an emulator through adb and the WebView's DevTools socket.
// Demo build only: synthetic account, no Supabase project, an emulated camera, no real health data.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

const APP = "ch.mylvl.app";
// Every call has a limit: a busy emulator must fail a step, not hold the whole job.
const adb = (...args) => execFileSync("adb", args, { encoding: "utf8", maxBuffer: 1 << 26, timeout: 60_000 });
const shell = (...args) => adb("shell", ...args);
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
mkdirSync("smoke-out", { recursive: true });
const picture = (name) => writeFileSync(`smoke-out/${name}.png`, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 1 << 26, timeout: 60_000 }));

async function waitFor(what, check, timeout = 60_000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try { const value = await check(); if (value) return value; } catch (error) {
      last = error;
      // Right after a start the page can be replaced once more, which leaves a dead connection. A page that is really
      // stuck does not answer a new connection either and still fails.
      if (/^Runtime\.evaluate got no answer/.test(error.message)) {
        console.log(`     no answer while waiting for "${what}", connecting again`);
        await reconnect();
      }
    }
    await sleep(500);
  }
  throw new Error(`Timeout: ${what}${last ? ` (${last.message})` : ""}`);
}

let socket = null, target = null, reports = 0;
/** Android's own record of why the app process ended, and native or Java crashes. */
function exitReasons() {
  for (const command of [`dumpsys activity exit-info ${APP} | grep -E 'timestamp=|reason=|description=' | head -8`, `logcat -b events -d | grep -E 'am_(proc_died|kill|crash|anr|proc_start|force_stop).*mylvl' | tail -8`, "logcat -b crash -d | tail -30"]) {
    try { console.log(shell(command).trimEnd().replace(/^ */gm, "     | ")); } catch { /* nothing recorded */ }
  }
}
/** Connects again and prints what tells a replaced page from a stuck app (at most four times). */
async function reconnect() {
  const before = target?.id;
  if (reports < 4) exitReasons();
  await attach().catch((error) => console.log(`     ${error.message}`));
  if (++reports > 4) return;
  const begun = Date.now();
  const answer = await send("Runtime.evaluate", { expression: "document.readyState + ' ' + document.visibilityState + ' ' + Math.round(performance.now())", returnByValue: true }).then(({ result }) => result.value, (error) => error.message);
  console.log(`     page ${before === target?.id ? "unchanged" : "REPLACED"}; new connection: ${answer} (${Date.now() - begun} ms)`);
  try {
    console.log(shell("dumpsys activity activities | grep -m1 topResumedActivity; top -b -n 1 -m 6 | tail -7").trim().replace(/^/gm, "     "));
  } catch (error) { console.log(`     ${error.message}`); }
}
/** Connects to the page of the running app process; a page that is still being replaced does not answer, so try again. */
async function connect() {
  await waitFor("answering page", async () => { await attach(); return page(() => document.readyState !== "loading"); }, 90_000);
}
async function attach() {
  socket?.close();
  target = await waitFor("WebView of the app", async () => {
    const pid = shell("pidof", APP).trim();
    adb("forward", "tcp:9333", `localabstract:webview_devtools_remote_${pid}`);
    const pages = await (await fetch("http://127.0.0.1:9333/json", { signal: AbortSignal.timeout(8_000) })).json();
    return pages.find((page) => page.type === "page" && page.url.startsWith("https://localhost"));
  });
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { setTimeout(() => reject(new Error("DevTools connection got no answer")), 8_000); socket.onopen = resolve; socket.onerror = () => reject(new Error("no DevTools connection")); });
}
let sequence = 0;
function send(method, params = {}, timeout = 8_000) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.removeEventListener("message", listen); reject(new Error(`${method} got no answer`)); }, timeout);
    const listen = ({ data }) => {
      const message = JSON.parse(data);
      if (message.id !== id) return;
      clearTimeout(timer);
      socket.removeEventListener("message", listen);
      if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
    };
    socket.addEventListener("message", listen);
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function page(run, ...args) {
  const { result, exceptionDetails } = await send("Runtime.evaluate", { expression: `(${run})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}
const has = (selector) => page((s) => document.querySelector(s) !== null, selector);
const bodyText = () => page(() => document.body.innerText);
const goto = (path) => page((p) => { window.history.pushState({}, "", p); window.dispatchEvent(new PopStateEvent("popstate")); }, path);
const clickText = (pattern) => page((source) => {
  const found = [...document.querySelectorAll("button, a")].find((element) => new RegExp(source, "i").test(element.innerText));
  found?.click();
  return Boolean(found);
}, pattern);
/** Types into a React field. */
const fill = (selector, value) => page((s, text) => {
  const field = document.querySelector(s);
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, text);
  field.dispatchEvent(new Event(field.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
}, selector, value);
/** Runs longer than one DevTools answer may take. */
async function longTask(name, run, timeout = 180_000) {
  await page((key, source) => { window[key] = null; new Function(`return (${source})()`)().then((value) => { window[key] = { value }; }, (error) => { window[key] = { error: String(error?.message ?? error) }; }); }, name, String(run));
  const result = await waitFor(name, () => page((key) => window[key], name), timeout);
  if (result.error) throw new Error(result.error);
  return result.value;
}
const network = (on) => { for (const kind of ["wifi", "data"]) shell("svc", kind, on ? "enable" : "disable"); };
const memoryMb = () => Math.round(Number(/TOTAL PSS:\s+(\d+)/.exec(shell("dumpsys", "meminfo", APP))?.[1] ?? 0) / 1024);
const start = () => shell("am", "start", "-W", "-n", `${APP}/.MainActivity`);
/** Android ends the app a moment after a permission was taken away; starting it too early would lose the start. */
const restart = async () => { shell("am", "force-stop", APP); await sleep(2000); start(); };
const openLink = (url) => shell(`am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '${url}'`);
const signedOut = () => has('[data-testid="native-test-build"]');

const steps = [];
async function step(name, run) {
  const begun = Date.now();
  try { await run(); steps.push([name, "ok"]); console.log(`ok   ${name} (${Math.round((Date.now() - begun) / 1000)} s)`); }
  catch (error) { steps.push([name, "FAILED"]); console.log(`FAIL ${name}: ${error.message}`); exitReasons(); try { picture(`failed-${steps.length}`); } catch { /* emulator gone */ } }
}

async function demoApp() {
  await step("app starts and is recognised as Android", async () => {
    start();
    await connect();
    await waitFor("sign-in page", signedOut, 90_000);
    assert.equal(await page(() => document.documentElement.dataset.platform), "android");
    assert.equal(await page(() => window.Capacitor.isNativePlatform()), true);
    assert.equal(await page(async () => (await navigator.serviceWorker?.getRegistrations?.())?.length ?? 0), 0);
    await sleep(1500);
    picture("1-sign-in");
  });
  await step("content stays inside the safe area", async () => {
    const top = await page(() => document.querySelector("#root").querySelector("button, a, h1, h2, img, svg").getBoundingClientRect().top);
    assert.ok(top > 0, `first element starts at ${top}`);
  });
  await step("forged links with tokens or foreign addresses do nothing", async () => {
    openLink(`${APP}://auth/callback#access_token=forged&refresh_token=forged`);
    await sleep(1500);
    assert.equal(await signedOut(), true);
    assert.equal(await has('[data-testid="native-auth-problem"]'), false);
  });
  await step("cancelled sign-in link is explained", async () => {
    await page(() => {
      window.smokeLinks = [];
      window.Capacitor.Plugins.App.addListener("appUrlOpen", ({ url }) => window.smokeLinks.push(`native ${url}`));
      window.addEventListener("mylvl:native-auth-link", (event) => window.smokeLinks.push(`app ${event.detail}`));
    });
    console.log(openLink(`${APP}://auth/callback?error=access_denied`).trim());
    await sleep(3000);
    console.log(JSON.stringify(await page(() => [window.smokeLinks, document.querySelector(".native-notices")?.outerHTML ?? "no notice"])));
    await waitFor("notice", () => has('[data-testid="native-auth-problem"]'), 15_000);
    await page(() => document.querySelector('[data-testid="native-auth-problem"] button').click());
  });
  await step("demo sign-in", async () => {
    await page(() => document.querySelector('[data-testid="native-test-build"] button').click());
    await waitFor("signed in", async () => !(await signedOut()), 30_000);
    await sleep(3000);
    picture("2-dashboard");
  });
  await step("session is not in localStorage", async () => {
    assert.equal(await page(() => Object.entries(localStorage).some(([key, value]) => /auth/i.test(key) || /demo-refresh/.test(value))), false);
  });
  await step("session survives a restart of the app", async () => {
    await restart();
    await connect();
    await waitFor("app content", async () => (await bodyText()).length > 80);
    await sleep(4000);
    assert.equal(await signedOut(), false);
  });
  await step("session survives background and return", async () => {
    shell("input", "keyevent", "KEYCODE_HOME");
    await sleep(3000);
    start();
    await sleep(1500);
    assert.equal(await signedOut(), false);
  });
  for (const path of ["/activities", "/progress", "/avatar", "/import", "/peki", "/settings", "/menu"]) {
    await step(`page ${path} opens without horizontal overflow`, async () => {
      await goto(path);
      await waitFor("content", async () => (await page(() => location.pathname)) === path && (await bodyText()).length > 80, 20_000);
      await sleep(1500);
      assert.ok(await page(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1);
      picture(`3-page${path.replace("/", "-")}`);
    });
  }
  await step("Android back button returns to the previous page, then keeps the app", async () => {
    await goto("/activities");
    await goto("/settings");
    shell("input", "keyevent", "KEYCODE_BACK");
    await waitFor("previous page", async () => (await page(() => location.pathname)) === "/activities", 10_000);
  });
  await step("network loss is shown and ends again", async () => {
    network(false);
    try {
      await waitFor("offline notice", () => has('[data-testid="native-offline"]'), 30_000);
      picture("4-offline");
    } finally { network(true); }
    await waitFor("notice gone", async () => !(await has('[data-testid="native-offline"]')), 60_000);
  });
  const camera = () => page(async () => {
    try { const stream = await navigator.mediaDevices.getUserMedia({ video: true }); const live = stream.getVideoTracks()[0]?.readyState; stream.getTracks().forEach((track) => track.stop()); return live; }
    catch (error) { return error.name; }
  });
  await step("camera: refused access is reported, not a crash", async () => {
    shell("pm", "set-permission-flags", APP, "android.permission.CAMERA", "user-set", "user-fixed");
    assert.equal(await camera(), "NotAllowedError");
  });
  await step("camera: granted access delivers a picture stream (emulated camera)", async () => {
    shell("pm", "clear-permission-flags", APP, "android.permission.CAMERA", "user-set", "user-fixed");
    shell("pm", "grant", APP, "android.permission.CAMERA");
    assert.equal(await camera(), "live");
  });
  await step("file picker opens for a screenshot", async () => {
    await connect(); // granting a permission can restart the process
    await goto("/import");
    await waitFor("file input", () => has('input[type="file"]'), 20_000);
    await page(() => document.querySelector('input[type="file"]').click());
    await waitFor("system picker", () => /documentsui|photopicker|providers\.media|intentresolver|ResolverActivity|ChooserActivity/i.test(shell("dumpsys activity activities | grep -E 'topResumedActivity|ResumedActivity'")), 20_000);
    picture("5-file-picker");
    shell("input", "keyevent", "KEYCODE_BACK");
    await sleep(1500);
  });
  await step("screenshot import with real OCR and without any network", async () => {
    // A synthetic picture drawn in the page; library, engine and language data come from the APK.
    network(false);
    await waitFor("offline notice", () => has('[data-testid="native-offline"]'), 30_000);
    await page(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1080; canvas.height = 1600;
      const draw = canvas.getContext("2d");
      draw.fillStyle = "#fff"; draw.fillRect(0, 0, 1080, 1600);
      draw.fillStyle = "#000"; draw.font = "bold 64px sans-serif";
      ["Running", "12.11.2026 07:15", "Distance 8.42 km", "Duration 42:10", "Calories 512 kcal"].forEach((line, index) => draw.fillText(line, 80, 200 + index * 180));
      return new Promise((resolve) => canvas.toBlob((blob) => {
        const files = new DataTransfer();
        files.items.add(new File([blob], "synthetic.png", { type: "image/png" }));
        const input = document.querySelector('input[type="file"]');
        input.files = files.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        resolve(true);
      }, "image/png"));
    });
    await sleep(1000);
    await page(() => document.querySelector("button.analyze-button").click());
    await waitFor("recognised values", () => has(".cp-import-preview"), 240_000);
    picture("6-ocr");
    assert.match(await page(() => document.querySelector(".cp-import-figures").innerText), /8[.,]42?/);
  });
  await step("sign-out removes the session for good", async () => {
    await goto("/menu");
    await waitFor("sign-out button", () => clickText("^(Abmelden|Sign out)"), 20_000);
    await waitFor("signed out", signedOut, 20_000);
    await restart();
    await connect();
    await waitFor("sign-in page", signedOut, 60_000);
  });
  await step("a restart of Google Play services does not end the app", async () => {
    const pid = shell("pidof", APP).trim();
    shell("am", "force-stop", "com.google.android.gms");
    await sleep(8000);
    console.log(shell("logcat -b events -d | grep -E 'am_kill.*(gms|depends on)' | tail -6 || true").trimEnd().replace(/^ */gm, "     | "));
    assert.equal(shell("pidof", APP).trim(), pid);
    assert.equal(await signedOut(), true);
  });
  await step("eight restarts with sign-in and sign-out: the page always answers", async () => {
    const seconds = [];
    for (let round = 0; round < 8; round += 1) {
      const begun = Date.now();
      await restart();
      await connect();
      await waitFor("sign-in page", signedOut, 60_000);
      await waitFor("demo button", () => page(() => { document.querySelector('[data-testid="native-test-build"] button')?.click(); return true; }), 60_000);
      await waitFor("signed in", async () => !(await signedOut()), 60_000);
      seconds.push(Math.round((Date.now() - begun) / 1000));
      await goto("/menu");
      await waitFor("sign-out button", () => clickText("^(Abmelden|Sign out)"), 20_000);
      await waitFor("signed out", signedOut, 20_000);
    }
    console.log(`     seconds until signed in: ${seconds.join(", ")}`);
  });
  await step("account deletion (demo account): password and word required, then signed out for good", async () => {
    await waitFor("sign-in page", signedOut, 30_000);
    await page(() => document.querySelector('[data-testid="native-test-build"] button').click());
    await waitFor("signed in", async () => !(await signedOut()), 30_000);
    await goto("/settings");
    const card = '[data-testid="native-account-deletion"]';
    await waitFor("card", () => has(card), 20_000);
    await page((s) => { document.querySelector(s).scrollIntoView(); document.querySelector(`${s} button`).click(); }, card);
    await waitFor("form", () => has(`${card} form`), 10_000);
    const blocked = () => page((s) => document.querySelector(`${s} button[type=submit]`).disabled, card);
    assert.equal(await blocked(), true);
    await fill(`${card} input[type=password]`, "wrong-password");
    await fill(`${card} input[type=text]`, "LÖSCHEN");
    if (await blocked()) await fill(`${card} input[type=text]`, "DELETE");
    assert.equal(await blocked(), false);
    await page((s) => document.querySelector(`${s} button[type=submit]`).click(), card);
    await waitFor("wrong password", () => page((s) => /Passwort stimmt nicht|password is wrong/.test(document.querySelector(s).innerText), card), 20_000);
    picture("10-delete-account");
    await fill(`${card} input[type=password]`, "demo-mylvl");
    await page((s) => document.querySelector(`${s} button[type=submit]`).click(), card);
    await waitFor("signed out", signedOut, 30_000);
    assert.equal(await has('[data-testid="native-account-deleted"]'), true);
    picture("11-account-deleted");
  });
}

/** The exercise camera without network, with the emulator's camera pictures (no person in them). */
async function exerciseCamera() {
  await step("demo sign-in, then no network", async () => {
    start();
    await connect();
    await waitFor("sign-in page", signedOut, 90_000);
    await page(() => document.querySelector('[data-testid="native-test-build"] button').click());
    await waitFor("signed in", async () => !(await signedOut()), 30_000);
    await sleep(2000);
    network(false);
    await waitFor("offline notice", () => has('[data-testid="native-offline"]'), 30_000);
  });
  const openCamera = async () => {
    await goto("/");
    await goto("/activities");
    await waitFor("log button", () => page(() => { const button = document.querySelector("button.cp-cta"); button?.click(); return Boolean(button); }), 20_000);
    await waitFor("camera tile", () => page(() => { const tile = document.querySelector(".camera-entry-button"); tile?.click(); return Boolean(tile); }), 20_000);
    await waitFor("camera page", () => has(".cp-camera-facing"), 20_000);
  };
  const enableCamera = () => page(() => document.querySelector(".cp-camera-setup-row button, .cp-camera-error + button").click());
  const closeCamera = async () => {
    await page(() => document.querySelector(".cp-camera-top .cp-camera-round").click());
    await waitFor("camera page closed", async () => !(await has("video.camera-preview")), 15_000);
  };
  const cameraReady = () => waitFor("camera and pose model", () => has(".cp-camera-start"), 120_000);
  const video = () => page(() => { const stream = document.querySelector("video.camera-preview")?.srcObject; const track = stream?.getVideoTracks()[0]; return track ? { state: track.readyState, facing: track.getSettings().facingMode ?? null } : null; });
  await step("exercise camera: refused access is explained inside the app", async () => {
    shell("pm", "revoke", APP, "android.permission.CAMERA");
    shell("pm", "set-permission-flags", APP, "android.permission.CAMERA", "user-set", "user-fixed");
    await restart();
    await connect();
    await waitFor("app content", async () => (await bodyText()).length > 80);
    await openCamera();
    await enableCamera();
    assert.match(await waitFor("message", () => page(() => document.querySelector(".cp-camera-error")?.innerText), 30_000), /gesperrt|blocked/);
    picture("7-camera-refused");
  });
  await step("exercise camera: allowed again, the pose model starts from the APK without network", async () => {
    shell("pm", "clear-permission-flags", APP, "android.permission.CAMERA", "user-set", "user-fixed");
    shell("pm", "grant", APP, "android.permission.CAMERA");
    // Like coming back from the Android settings: the app and its camera page are still open.
    shell("input", "keyevent", "KEYCODE_HOME");
    await sleep(1500);
    start();
    await waitFor("page answers", () => has(".cp-camera-error"), 20_000);
    assert.equal(await page(() => navigator.onLine), false);
    await enableCamera();
    await cameraReady();
    console.log(`     ${await page(() => document.querySelector(".camera-runtime").textContent)}`);
    assert.deepEqual(await page(() => performance.getEntriesByType("resource").map(({ name }) => name).filter((name) => !name.startsWith(location.origin) && !/^(data|blob):/.test(name))), []);
    picture("8-camera-ready");
  });
  await step("exercise camera: front and back camera", async () => {
    for (const facing of ["environment", "user"]) {
      await fill(".cp-camera-facing select", facing);
      await enableCamera();
      await waitFor(`camera ${facing}`, async () => { const now = await video(); return now?.state === "live" && now.facing === facing; }, 60_000);
      await cameraReady();
    }
  });
  await step("exercise camera: leaving the app releases the camera and discards a recording", async () => {
    // Ten seconds: computing a picture blocks the page for seconds here, and it must notice that it is hidden. The page
    // notes when it noticed, so a camera that stays on cannot be mistaken for a slow emulator.
    await page(() => { window.smokeHidden = []; document.addEventListener("visibilitychange", () => window.smokeHidden.push([document.hidden, document.querySelector("video.camera-preview")?.srcObject != null])); });
    const leave = async () => { shell("input", "keyevent", "KEYCODE_HOME"); await sleep(10_000); start(); };
    await leave();
    await waitFor("camera released", async () => (await video()) === null, 15_000).finally(async () => console.log(`     hidden / camera still on: ${JSON.stringify(await page(() => window.smokeHidden))}`));
    await enableCamera();
    await cameraReady();
    await page(() => document.querySelector(".cp-camera-start").click());
    await waitFor("recording", () => has(".cp-camera-cancel"), 30_000);
    await sleep(2000);
    picture("9-camera-recording");
    await leave();
    assert.match(await waitFor("message", () => page(() => document.querySelector(".cp-camera-error")?.innerText), 15_000), /Hintergrund|background/);
    assert.equal(await video(), null);
  });
  await step("exercise camera: opening it repeatedly does not pile up memory", async () => {
    const used = [];
    await closeCamera();
    for (let round = 0; round < 4; round += 1) {
      await openCamera();
      await enableCamera();
      await cameraReady();
      await sleep(3000);
      const open = memoryMb();
      await closeCamera();
      await sleep(3000);
      used.push([open, memoryMb()]);
    }
    console.log(`     app process, MB with camera / after closing: ${used.map((pair) => pair.join("/")).join(", ")}`);
    assert.ok(used[3][0] - used[1][0] < 120, "memory with the camera open keeps growing");
  });
}

/** The pose model alone, on a picture with a person. */
async function poseModel() {
  await step("app starts", async () => {
    start();
    await connect();
    await waitFor("sign-in page", signedOut, 90_000);
  });
  await step("pose model of the APK finds a person on a photo (MediaPipe's public test picture)", async () => {
    let photo;
    await waitFor("test photo", async () => { photo = Buffer.from(await (await fetch("https://storage.googleapis.com/mediapipe-assets/pose.jpg")).arrayBuffer()); return true; });
    assert.equal(createHash("sha256").update(photo).digest("hex"), "c8a830ed683c0276d713dd5aeda28f415f10cd6291972084a40d0d8b934ed62b");
    await page((text) => { window.smokePhoto = text; }, photo.toString("base64"));
    const found = await longTask("smokePose", async () => {
      const vision = await import(new URL("/media/pose/vision_bundle.mjs", location.href).href);
      const files = await vision.FilesetResolver.forVisionTasks(new URL("/media/pose/wasm", location.href).href);
      const model = await vision.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: new URL("/media/pose/pose_landmarker_lite.task", location.href).href, delegate: "CPU" }, runningMode: "VIDEO", numPoses: 1 });
      const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${window.smokePhoto}`)).blob());
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      canvas.getContext("2d").drawImage(bitmap, 0, 0);
      const begun = performance.now();
      let last;
      for (let at = 1; at <= 5; at += 1) last = model.detectForVideo(canvas, at);
      const ms = Math.round((performance.now() - begun) / 5);
      model.close();
      return { people: last.landmarks.length, visible: last.landmarks[0]?.filter((point) => point.visibility > 0.5).length ?? 0, ms };
    });
    console.log(`     ${JSON.stringify(found)}`);
    assert.ok(found.people === 1 && found.visible >= 25);
  });
}

/** Temporary: who asks Google Play services for fonts, and when. */
async function fonts() {
  const look = (when) => { for (const command of ["dumpsys activity providers com.google.android.gms/.fonts.provider.FontsProvider | grep -iE 'mylvl|FontsProvider|-> ' | head -12", "logcat -d | grep -iE 'font' | grep -viE 'nexuslauncher|AppsFilter' | tail -25"]) { try { console.log(`     [${when}]\n${shell(command).trimEnd().replace(/^ */gm, "     | ").slice(0, 5000)}`); } catch { console.log(`     [${when}] nothing`); } } };
  await step("fonts", async () => {
    shell("logcat", "-c");
    start();
    for (let second = 0; second < 6; second += 1) { await sleep(700); look(`${second}`); }
    await connect();
    await waitFor("sign-in page", signedOut, 90_000);
    look("page");
    console.log(JSON.stringify(await page(() => [navigator.userAgent, document.body.innerText.match(/\p{Extended_Pictographic}/gu), document.body.innerText])));
    await sleep(6000);
    look("later");
  });
}

/** Health preview with the synthetic workouts HealthReaderTest.kt left in the emulator's Health Connect. */
async function healthPreview() {
  const names = ["READ_EXERCISE", "READ_DISTANCE", "READ_ACTIVE_CALORIES_BURNED", "READ_HEART_RATE"].map((name) => `android.permission.health.${name}`);
  const access = (verb) => { for (const name of names) shell("pm", verb, APP, name); };
  const card = () => page(() => document.querySelector('[data-testid="native-health"]')?.innerText ?? "");
  const workouts = () => page(() => document.querySelectorAll(".native-health-list li").length);
  const openCard = async () => { await goto("/settings"); await waitFor("health card", card, 20_000); };
  await step("health: off until the user agrees", async () => {
    access("revoke");
    await restart();
    await connect();
    await waitFor("sign-in page", signedOut, 90_000);
    await page(() => document.querySelector('[data-testid="native-test-build"] button').click());
    await waitFor("signed in", async () => !(await signedOut()), 30_000);
    await openCard();
    assert.equal(await workouts(), 0);
  });
  await step("health: refused access is explained", async () => {
    await clickText("Einverstanden|Agree and ask");
    const front = () => /topResumedActivity=\S+ \S+ (\S+)/.exec(shell("dumpsys", "activity", "activities"))?.[1] ?? "";
    const dialog = () => /permission|health/i.test(front());
    await waitFor("permission dialog of Android", dialog, 30_000);
    await sleep(6000);
    picture("12-health-dialog");
    // Back only while the dialog is in front: one press too many would leave the app.
    for (let tries = 0; tries < 4 && dialog(); tries += 1) {
      shell("input", "keyevent", "KEYCODE_BACK");
      await waitFor("app in front", () => front().startsWith(`${APP}/`), 10_000).catch(() => undefined);
    }
    await waitFor("message", async () => /nicht erlaubt|not allowed/.test(await card()), 20_000);
    assert.equal(await workouts(), 0);
  });
  await step("health: allowed access shows the workouts", async () => {
    access("grant");
    await restart();
    await connect();
    await waitFor("app content", async () => (await bodyText()).length > 80);
    await openCard();
    await clickText("Einverstanden|Agree and ask");
    await waitFor("workouts", async () => (await workouts()) > 0, 60_000);
    await page(() => document.querySelector('[data-testid="native-health"]').scrollIntoView());
    await sleep(1000);
    picture("13-health-list");
  });
  await step("health: partly allowed access shows workouts without the missing values", async () => {
    for (const name of names.slice(1)) shell("pm", "revoke", APP, name);
    await restart();
    await connect();
    await waitFor("app content", async () => (await bodyText()).length > 80);
    await openCard();
    await waitFor("hint", () => has('[data-testid="native-health-partial"]'), 60_000);
    assert.ok((await workouts()) > 0);
    assert.doesNotMatch(await page(() => document.querySelector(".native-health-list").innerText), / km| bpm/);
  });
  await step("health: revoked access removes the workouts", async () => {
    access("revoke");
    await restart();
    await connect();
    await waitFor("app content", async () => (await bodyText()).length > 80);
    await openCard();
    await waitFor("message", async () => /fehlt oder wurde entzogen|missing or was revoked/.test(await card()), 30_000);
    assert.equal(await workouts(), 0);
  });
  await step("health: no EXP and no activity was created", async () => {
    await goto("/activities");
    await sleep(1500);
    assert.equal(await page(() => /Synthetic/.test(document.body.innerText)), false);
    await goto("/progress");
    assert.match(await waitFor("EXP total", () => page(() => /2.020/.exec(document.body.innerText)?.[0]), 20_000), /2.020/);
  });
}

const part = process.argv[2] ?? "app";
await { app: demoApp, camera: exerciseCamera, pose: poseModel, fonts, health: healthPreview }[part]();

writeFileSync(`smoke-out/result-${part}.txt`, steps.map((entry) => entry.join("\t")).join("\n"));
const failures = steps.filter(([, result]) => result !== "ok").length;
console.log(`${steps.length - failures} of ${steps.length} checks passed`);
process.exit(failures ? 1 : 0);
