// Renders the app icons and splash pictures of both native projects from public/icon.svg.
// Usage: node native/tools/icons.mjs   (run only when the logo changes; needs a globally installed Playwright)
import { readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const svg = await readFile("public/icon.svg", "utf8");
const background = "#111319";
const logo = svg.replace(/<rect[^>]*\/>/, "");
const res = "android/app/src/main/res";
const assets = "ios/App/App/Assets.xcassets";
const browser = await chromium.launch();
const page = await browser.newPage();

async function render(file, size, { scale = 1, shape = "square", transparent = false } = {}) {
  await page.setViewportSize({ width: size, height: size });
  const radius = { square: "0", round: "50%", rounded: "22%" }[shape];
  await page.setContent(`<style>*{margin:0}html,body{background:transparent}div{width:${size}px;height:${size}px;display:grid;place-items:center;overflow:hidden;
    border-radius:${radius};background:${transparent ? "transparent" : background}}svg{width:${size * scale}px;height:${size * scale}px}</style><div>${logo}</div>`);
  await writeFile(file, await page.screenshot({ omitBackground: shape !== "square" || transparent }));
}

for (const [density, factor] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  await render(`${res}/mipmap-${density}/ic_launcher.png`, 48 * factor, { shape: "rounded" });
  await render(`${res}/mipmap-${density}/ic_launcher_round.png`, 48 * factor, { shape: "round", scale: 0.9 });
  // Adaptive icon: 108 dp canvas of which launchers show the middle 72 dp.
  await render(`${res}/mipmap-${density}/ic_launcher_foreground.png`, 108 * factor, { transparent: true, scale: 0.62 });
}
await render(`${assets}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024);
await render(`${assets}/Splash.imageset/splash.png`, 1366, { scale: 0.18 });
for (const name of ["splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"]) await rm(`${assets}/Splash.imageset/${name}`, { force: true });
await writeFile(`${assets}/Splash.imageset/Contents.json`, `${JSON.stringify({ images: [{ idiom: "universal", filename: "splash.png", scale: "1x" }], info: { version: 1, author: "xcode" } }, null, 2)}\n`);
await browser.close();
