// Serves the pinned Tesseract files from a local node_modules; without it the production CDN URLs load.
import { readFile } from "node:fs/promises";

export async function routeTesseract(context, assets) {
  if (!assets) return;
  const mime = (path) => path.endsWith(".wasm") ? "application/wasm" : path.endsWith(".js") ? "application/javascript" : "application/octet-stream";
  await context.route(/^https:\/\/(cdn\.jsdelivr\.net|tessdata\.projectnaptha\.com)\//, async (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    let match, file;
    if ((match = path.match(/^\/npm\/tesseract\.js@[^/]+\/(.+)$/))) file = `${assets}/tesseract.js/${match[1]}`;
    else if ((match = path.match(/^\/npm\/tesseract\.js-core@[^/]+\/(.+)$/))) file = `${assets}/tesseract.js-core/${match[1]}`;
    else if ((match = path.match(/^\/npm\/@tesseract\.js-data\/([a-z_]+)\/([^/]+)\/(.+)$/))) file = `${assets}/@tesseract.js-data/${match[1]}/${match[2]}/${match[3]}`;
    else if ((match = path.match(/^\/([^/]+)\/([a-z_]+)\.traineddata\.gz$/))) file = `${assets}/@tesseract.js-data/${match[2]}/${match[1]}/${match[2]}.traineddata.gz`;
    try { await route.fulfill({ status: 200, body: await readFile(file), headers: { "content-type": mime(file), "access-control-allow-origin": "*" } }); }
    catch { await route.fulfill({ status: 404, body: "not available" }); }
  });
}
