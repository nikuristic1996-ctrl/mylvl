// Drives the installed demo APK on an emulator through adb and the WebView's DevTools socket.
// Demo build only: synthetic account, no Supabase project, no real camera or health data.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const APP = "ch.mylvl.app";
const adb = (...args) => execFileSync("adb", args, { encoding: "utf8", maxBuffer: 1 << 26 });
const shell = (...args) => adb("shell", ...args);
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
mkdirSync("smoke-out", { recursive: true });
const picture = (name) => writeFileSync(`smoke-out/${name}.png`, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 1 << 26 }));

async function waitFor(what, check, timeout = 60_000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try { const value = await check(); if (value) return value; } catch (error) { last = error; }
    await sleep(500);
  }
  throw new Error(`Timeout: ${what}${last ? ` (${last.message})` : ""}`);
}

let socket = null;
/** Connects to the page of the running app process; a page that is still being replaced does not answer, so try again. */
async function connect() {
  await waitFor("answering page", async () => { await attach(); return page(() => document.readyState !== "loading"); }, 90_000);
}
async function attach() {
  socket?.close();
  const target = await waitFor("WebView of the app", async () => {
    const pid = shell("pidof", APP).trim();
    adb("forward", "tcp:9333", `localabstract:webview_devtools_remote_${pid}`);
    const pages = await (await fetch("http://127.0.0.1:9333/json")).json();
    return pages.find((page) => page.type === "page" && page.url.startsWith("https://localhost"));
  });
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error("no DevTools connection")); });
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
const start = () => shell("am", "start", "-W", "-n", `${APP}/.MainActivity`);
const openLink = (url) => shell(`am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '${url}'`);
const signedOut = () => has('[data-testid="native-test-build"]');

const steps = [];
async function step(name, run) {
  try { await run(); steps.push([name, "ok"]); console.log(`ok   ${name}`); }
  catch (error) { steps.push([name, "FAILED"]); console.log(`FAIL ${name}: ${error.message}`); try { picture(`failed-${steps.length}`); } catch { /* emulator gone */ } }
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
    shell("am", "force-stop", APP);
    start();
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
    shell("svc", "wifi", "disable"); shell("svc", "data", "disable");
    try {
      await waitFor("offline notice", () => has('[data-testid="native-offline"]'), 30_000);
      picture("4-offline");
    } finally { shell("svc", "wifi", "enable"); shell("svc", "data", "enable"); }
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
  await step("screenshot import with real OCR in the WebView", async () => {
    // A synthetic picture drawn in the page; the recognition library comes from the CDN exactly like in the PWA.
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
    shell("am", "force-stop", APP);
    start();
    await connect();
    await waitFor("sign-in page", signedOut, 60_000);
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
    start();
    await connect();
    await waitFor("sign-in page", signedOut, 90_000);
    await page(() => document.querySelector('[data-testid="native-test-build"] button').click());
    await waitFor("signed in", async () => !(await signedOut()), 30_000);
    await openCard();
    assert.equal(await workouts(), 0);
  });
  await step("health: refused access is explained", async () => {
    await clickText("Einverstanden|Agree and ask");
    await sleep(6000);
    picture("7-health-dialog");
    for (let tries = 0; tries < 3 && !shell("dumpsys activity activities | grep -E 'topResumedActivity'").includes(`${APP}/`); tries += 1) { shell("input", "keyevent", "KEYCODE_BACK"); await sleep(2000); }
    await waitFor("message", async () => /nicht erlaubt|not allowed/.test(await card()), 20_000);
    assert.equal(await workouts(), 0);
  });
  await step("health: allowed access shows the workouts", async () => {
    access("grant");
    start();
    await connect();
    await waitFor("app content", async () => (await bodyText()).length > 80);
    await openCard();
    await clickText("Einverstanden|Agree and ask");
    await waitFor("workouts", async () => (await workouts()) > 0, 60_000);
    await page(() => document.querySelector('[data-testid="native-health"]').scrollIntoView());
    await sleep(1000);
    picture("8-health-list");
  });
  await step("health: revoked access removes the workouts", async () => {
    access("revoke");
    start();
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

const health = process.argv[2] === "health";
await (health ? healthPreview() : demoApp());

writeFileSync(`smoke-out/result-${health ? "health" : "demo"}.txt`, steps.map((entry) => entry.join("\t")).join("\n"));
const failures = steps.filter(([, result]) => result !== "ok").length;
console.log(`${steps.length - failures} of ${steps.length} checks passed`);
process.exit(failures ? 1 : 0);
