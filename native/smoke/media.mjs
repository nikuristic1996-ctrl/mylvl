// Chromium check of the packed OCR and pose files with every other address blocked (.github/workflows/mobile-android.yml).
//   1. OCR: the native variant reads synthetic screenshots exactly like the web variant.
//   2. The built demo app imports a screenshot and finds a person on a photo without any request leaving the app.
// Needs dist-native (demo profile). The photo is MediaPipe's public test picture; it is not part of the app.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { chromium } from "playwright";
import { useLocalMedia } from "../media/vitePlugin.ts";
import { buildScenarios } from "../../tests/ocr-real/syntheticScenarios.mjs";

const OCR = "src/features/import/screenshotOcr.ts", MEDIA = "native/media/files", APP = "dist-native";
const PHOTO = { url: "https://storage.googleapis.com/mediapipe-assets/pose.jpg", sha256: "c8a830ed683c0276d713dd5aeda28f415f10cd6291972084a40d0d8b934ed62b" };
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2" };
mkdirSync("smoke-out", { recursive: true });

const server = createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url, "http://app").pathname);
  const send = (body, type) => { response.writeHead(200, { "content-type": type }); response.end(body); };
  if (path === "/blank") return send("<!doctype html><title>blank</title>", "text/html");
  try { send(await readFile(join(APP, path === "/" ? "index.html" : path)), types[extname(path)] ?? (path === "/" ? "text/html" : "application/octet-stream")); }
  catch { send(await readFile(join(APP, "index.html")), "text/html"); }
});
await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
const origin = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

/** Only the app itself answers; every other address is recorded and refused. */
async function offlineContext(options = {}, allow = () => null) {
  const context = await browser.newContext(options);
  const blocked = [];
  await context.route((url) => url.origin !== origin, async (route) => {
    const answer = await allow(route.request().url());
    if (answer) return route.fulfill(answer);
    blocked.push(route.request().url());
    return route.abort("internetdisconnected");
  });
  return { context, blocked };
}

async function ocrVariant(name, transform, allow) {
  const { outputFiles } = await build({ entryPoints: [OCR], bundle: true, write: false, format: "iife", globalName: "MylvlOcr", target: "es2022",
    plugins: [{ name, setup: (setup) => setup.onLoad({ filter: /screenshotOcr\.ts$/ }, async ({ path }) => ({ contents: transform(await readFile(path, "utf8")), loader: "ts" })) }] });
  const { context, blocked } = await offlineContext({}, allow);
  const page = await context.newPage();
  await page.goto(`${origin}/blank`);
  await page.addScriptTag({ content: outputFiles[0].text });
  return { blocked, close: () => context.close(), read: (picture) => page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
    const { draft, rawText, confidence } = await window.MylvlOcr.recognizeScreenshot(new File([bytes], "synthetic.png", { type: "image/png" }), () => {});
    return { draft, rawText, confidence };
  }, picture.toString("base64")) };
}

const cdn = async (url) => {
  const { hostname, pathname } = new URL(url);
  if (hostname !== "cdn.jsdelivr.net") return null;
  const file = pathname.split("/").at(-1), language = /^(eng|deu)\.traineddata\.gz$/.exec(file)?.[1];
  const body = language ? gzipSync(await readFile(`${MEDIA}/ocr/${language}.traineddata`)) : await readFile(`${MEDIA}/ocr/${file}`);
  return { status: 200, body, headers: { "content-type": types[extname(file)] ?? "application/octet-stream", "access-control-allow-origin": "*" } };
};

const pictures = [];
for (const scenario of buildScenarios(Number(process.env.OCR_PICTURES ?? 8))) {
  const context = await browser.newContext({ viewport: { width: scenario.device.width, height: 860 }, deviceScaleFactor: scenario.device.scale });
  const page = await context.newPage();
  await page.setContent(scenario.html.replace("<body>", `<body style="zoom:${scenario.fontScale}">`));
  pictures.push({ scenario, png: await page.screenshot({ fullPage: true, type: "png" }) });
  await context.close();
}
const web = await ocrVariant("web", (code) => code, cdn);
const app = await ocrVariant("app", (code) => useLocalMedia(code, `/${OCR}`));
let correct = 0, checked = 0;
const times = [];
for (const { scenario, png } of pictures) {
  const expected = await web.read(png), started = Date.now();
  const actual = await app.read(png);
  times.push(Date.now() - started);
  assert.deepEqual(actual, expected, `${scenario.id}: app and web read the same`);
  for (const [field, value] of Object.entries(scenario.expected)) {
    if (value === "" || value === undefined) continue;
    checked += 1;
    if (Number.parseFloat(String(actual.draft[field]).replace(",", ".")) === Number.parseFloat(String(value).replace(",", ".")) || String(actual.draft[field]) === String(value)) correct += 1;
  }
}
assert.deepEqual(app.blocked, [], "the app variant asks for no other address");
await web.close(); await app.close();
console.log(`ok   OCR offline: ${pictures.length} synthetic screenshots read exactly like the web app (${correct} of ${checked} values correct, ${Math.round(times.reduce((a, b) => a + b) / times.length)} ms each)`);

const { context, blocked } = await offlineContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "de-CH" });
const page = await context.newPage();
const problems = [];
page.on("console", (message) => { if (/Content Security Policy|Refused to/i.test(message.text())) problems.push(message.text().slice(0, 300)); });
await page.goto(origin);
await page.locator('[data-testid="native-test-build"] button').click();
await page.waitForFunction(() => location.pathname === "/" && !document.querySelector('[data-testid="native-test-build"]'));
const go = (path) => page.evaluate((next) => { history.pushState({}, "", next); dispatchEvent(new PopStateEvent("popstate")); }, path);
await go("/import");
await page.locator('input[type="file"]').setInputFiles({ name: "synthetic.png", mimeType: "image/png", buffer: pictures[0].png });
await page.locator("button.analyze-button").click();
await page.locator(".cp-import-preview").waitFor({ timeout: 120_000 });
await page.screenshot({ path: "smoke-out/media-import.png" });
console.log("ok   the built demo app imports a screenshot without network");

// The model of the app on a photo of a person, through the same loader files as the camera screen.
const photo = Buffer.from(await (await fetch(PHOTO.url)).arrayBuffer());
assert.equal(createHash("sha256").update(photo).digest("hex"), PHOTO.sha256, "test photo");
for (const delegate of ["CPU", "GPU"]) {
  const result = await page.evaluate(async ({ b64, delegate }) => {
    const vision = await import(/* @vite-ignore */ new URL("/media/pose/vision_bundle.mjs", location.href).href);
    const files = await vision.FilesetResolver.forVisionTasks(new URL("/media/pose/wasm", location.href).href);
    const landmarker = await vision.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: new URL("/media/pose/pose_landmarker_lite.task", location.href).href, delegate }, runningMode: "VIDEO", numPoses: 1 });
    const bitmap = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob());
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    const blank = document.createElement("canvas"); blank.width = 640; blank.height = 480; blank.getContext("2d").fillRect(0, 0, 640, 480);
    const none = landmarker.detectForVideo(blank, 1).landmarks.length;
    const started = performance.now();
    const found = [2, 3, 4, 5, 6].map((at) => landmarker.detectForVideo(canvas, at));
    const ms = (performance.now() - started) / found.length;
    landmarker.close();
    const last = found.at(-1);
    return { none, people: last.landmarks.length, points: last.landmarks[0]?.length, world: last.worldLandmarks[0]?.length, visible: last.landmarks[0]?.filter((point) => point.visibility > 0.5).length, nose: last.landmarks[0]?.[0].y, ankle: last.landmarks[0]?.[27].y, ms: Math.round(ms) };
  }, { b64: photo.toString("base64"), delegate }).catch((error) => ({ error: error.message.slice(0, 300) }));
  if (delegate === "GPU" && result.error) { console.log(`info pose model on the software GPU of this machine: ${result.error}`); continue; }
  assert.ok(!result.error, result.error);
  assert.deepEqual([result.none, result.people, result.points, result.world], [0, 1, 33, 33]);
  assert.ok(result.visible >= 25 && result.nose < result.ankle, JSON.stringify(result));
  console.log(`ok   pose model offline (${delegate}): one person, ${result.visible} of 33 points visible, ${result.ms} ms per picture on this machine`);
}
const outside = blocked.filter((url) => !url.startsWith("data:"));
assert.deepEqual(outside, [], "nothing leaves the app");
console.log(`ok   no request to another address; ${problems.length} attempts stopped by the content security policy`);
for (const problem of new Set(problems)) console.log(`     ${problem}`);
assert.ok(problems.every((problem) => problem.includes("odml.pa.googleapis.com")), "only the MediaPipe metrics are stopped");
await browser.close();
server.close();
