import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateOcrPassDimensions, loadTesseractApi, MAX_DECODED_PIXELS, OCR_ASSETS, OCR_ERRORS, OcrCancelledError,
  recognizeScreenshot, resetTesseractApiForTests, withOcrTimeout,
} from "../src/features/import/screenshotOcr.ts";

// Phase 6.12: CDN/offline behaviour and memory discipline of the OCR runtime.
// Fake browser primitives only; no network, no real screenshots.

function installFakeBrowser({ width = 1179, height = 2556 } = {}) {
  const state = { liveCanvases: 0, maxLiveCanvases: 0, bitmapClosed: 0, bitmapOpen: 0, created: 0 };
  globalThis.createImageBitmap = async () => {
    state.bitmapOpen += 1;
    return { width, height, close() { state.bitmapClosed += 1; state.bitmapOpen -= 1; } };
  };
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, "canvas");
      state.created += 1;
      let w = 0;
      const canvas = {
        height: 0,
        get width() { return w; },
        set width(value) {
          if (w === 0 && value > 0) { state.liveCanvases += 1; state.maxLiveCanvases = Math.max(state.maxLiveCanvases, state.liveCanvases); }
          if (w > 0 && value === 0) state.liveCanvases -= 1;
          w = value;
        },
        getContext() {
          return {
            drawImage() {},
            getImageData: (_x, _y, cw, ch) => ({ data: new Uint8ClampedArray(cw * ch * 4) }),
            putImageData() {},
          };
        },
      };
      return canvas;
    },
  };
  return state;
}

function fakeTesseract({ recognize, createDelay = 0, failCreate = false } = {}) {
  const calls = { terminated: 0, recognized: 0 };
  const api = {
    createWorker: () => new Promise((resolve, reject) => setTimeout(() => failCreate ? reject(new Error("network")) : resolve({
      setParameters: async () => {},
      recognize: async (canvas) => { calls.recognized += 1; return recognize ? recognize(canvas) : { data: { text: "", confidence: 80, blocks: [] } }; },
      terminate: async () => { calls.terminated += 1; },
    }), createDelay)),
  };
  return { api, calls, importer: async () => api };
}

const file = { type: "image/png", size: 1000 };

test("a failed CDN import is reported as offline and the next attempt retries with a fresh URL", async () => {
  resetTesseractApiForTests();
  const urls = [];
  const { api } = fakeTesseract();
  let fail = true;
  const importer = async (url) => { urls.push(url); if (fail) throw new TypeError("Failed to fetch dynamically imported module"); return api; };
  await assert.rejects(loadTesseractApi(importer), (error) => error.message === OCR_ERRORS.offline);
  fail = false;
  assert.equal(await loadTesseractApi(importer), api);
  assert.deepEqual(urls, [OCR_ASSETS.library, OCR_ASSETS.library + "?retry=1"]);
});

test("a stalled CDN import times out instead of freezing, and can be retried", async () => {
  resetTesseractApiForTests();
  const { api } = fakeTesseract();
  let stall = true;
  const importer = (url) => stall ? new Promise(() => {}) : Promise.resolve(api);
  await assert.rejects(loadTesseractApi(importer, undefined, 20), (error) => error.message === OCR_ERRORS.timeout);
  stall = false;
  assert.equal(await loadTesseractApi(importer, undefined, 20), api);
});

test("withOcrTimeout honours abort signals", async () => {
  const controller = new AbortController();
  const pending = withOcrTimeout(new Promise(() => {}), 10_000, "slow", controller.signal);
  controller.abort();
  await assert.rejects(pending, OcrCancelledError);
});

test("passes are rendered one at a time and every buffer is released after success", async () => {
  resetTesseractApiForTests();
  const browser = installFakeBrowser();
  const seen = [];
  const { calls, importer } = fakeTesseract({ recognize: () => { seen.push(browser.liveCanvases); return { data: { text: "", confidence: 80, blocks: [] } }; } });
  const result = await recognizeScreenshot(file, () => {}, { importer });
  assert.ok(result.draft);
  assert.deepEqual(seen, [1, 1], "exactly one pass canvas is alive during each recognition");
  assert.equal(browser.maxLiveCanvases, 1);
  assert.equal(browser.liveCanvases, 0);
  assert.equal(browser.bitmapOpen, 0, "decoded image is closed");
  assert.equal(calls.terminated, 1, "worker and its WASM heap are released");
});

test("buffers and the worker are released when recognition fails", async () => {
  resetTesseractApiForTests();
  const browser = installFakeBrowser();
  const { calls, importer } = fakeTesseract({ recognize: () => { throw new Error("wasm out of memory"); } });
  await assert.rejects(recognizeScreenshot(file, () => {}, { importer }), /out of memory/);
  assert.equal(browser.liveCanvases, 0);
  assert.equal(browser.bitmapOpen, 0);
  assert.equal(calls.terminated, 1);
});

test("cancelling while the engine loads releases everything, including a worker that finishes late", async () => {
  resetTesseractApiForTests();
  const browser = installFakeBrowser();
  const { calls, importer } = fakeTesseract({ createDelay: 40 });
  const controller = new AbortController();
  const pending = recognizeScreenshot(file, (phase) => { if (/Starting OCR worker/.test(phase)) setTimeout(() => controller.abort(), 5); }, { importer, signal: controller.signal });
  await assert.rejects(pending, OcrCancelledError);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(calls.recognized, 0);
  assert.equal(calls.terminated, 1, "late worker is terminated");
  assert.equal(browser.liveCanvases, 0);
  assert.equal(browser.bitmapOpen, 0);
});

test("a language-data download failure becomes a retryable offline error", async () => {
  resetTesseractApiForTests();
  installFakeBrowser();
  const { importer } = fakeTesseract({ failCreate: true });
  await assert.rejects(recognizeScreenshot(file, () => {}, { importer }), (error) => error.message === OCR_ERRORS.offline);
});

test("oversized images are refused before any canvas is allocated", async () => {
  resetTesseractApiForTests();
  const browser = installFakeBrowser({ width: 8000, height: 8000 });
  assert.ok(8000 * 8000 > MAX_DECODED_PIXELS);
  const { importer } = fakeTesseract();
  await assert.rejects(recognizeScreenshot(file, () => {}, { importer }), (error) => error.message === OCR_ERRORS.tooLarge);
  assert.equal(browser.created, 0);
  assert.equal(browser.bitmapOpen, 0);
});

test("pass buffers stay within the mobile pixel budget for tall screenshots", () => {
  for (const [w, h] of [[1290, 2796], [1179, 2556], [1080, 9000], [3000, 4000]]) {
    for (const target of [1000, 720]) {
      const d = calculateOcrPassDimensions(w, h, target);
      assert.ok(d.width * d.height <= 4_000_000, `${w}x${h}@${target}`);
    }
  }
});

// P2 follow-up: oversized images are refused from the file header, before decoding.
import { readImageHeaderDimensions } from "../src/features/import/screenshotOcr.ts";

function pngHeader(width, height) {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width); new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
}
function jpegHeader(width, height) {
  // SOI, APP1 (EXIF-sized padding) then SOF0 with height/width.
  const app1 = new Uint8Array(2002); app1.set([0xff, 0xe1, 0x07, 0xd0]);
  const sof = new Uint8Array([0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 3]);
  return new Uint8Array([0xff, 0xd8, ...app1, ...sof]);
}
function webpHeader(kind, width, height) {
  const bytes = new Uint8Array(40); const ascii = (i, text) => [...text].forEach((c, k) => { bytes[i + k] = c.charCodeAt(0); });
  ascii(0, "RIFF"); ascii(8, "WEBP"); ascii(12, kind);
  if (kind === "VP8X") { const w = width - 1, h = height - 1; bytes.set([w & 255, (w >> 8) & 255, (w >> 16) & 255, h & 255, (h >> 8) & 255, (h >> 16) & 255], 24); }
  if (kind === "VP8 ") bytes.set([0x9d, 0x01, 0x2a, width & 255, width >> 8, height & 255, height >> 8], 23);
  if (kind === "VP8L") { const w = width - 1, h = height - 1; bytes[20] = 0x2f; bytes.set([w & 255, ((w >> 8) & 0x3f) | ((h & 3) << 6), (h >> 2) & 255, (h >> 10) & 0x0f], 21); }
  return bytes;
}

test("image dimensions are read from PNG, JPEG and WebP headers without decoding", () => {
  assert.deepEqual(readImageHeaderDimensions(pngHeader(1290, 2796)), { width: 1290, height: 2796 });
  assert.deepEqual(readImageHeaderDimensions(jpegHeader(1179, 2556)), { width: 1179, height: 2556 });
  assert.deepEqual(readImageHeaderDimensions(webpHeader("VP8X", 1080, 2400)), { width: 1080, height: 2400 });
  assert.deepEqual(readImageHeaderDimensions(webpHeader("VP8 ", 1080, 2400)), { width: 1080, height: 2400 });
  assert.deepEqual(readImageHeaderDimensions(webpHeader("VP8L", 1080, 2400)), { width: 1080, height: 2400 });
  assert.equal(readImageHeaderDimensions(new Uint8Array([1, 2, 3])), null);
});

test("an oversized image is refused from its header before it is decoded", async () => {
  resetTesseractApiForTests();
  let decodes = 0;
  globalThis.createImageBitmap = async () => { decodes += 1; return { width: 10, height: 10, close() {} }; };
  const huge = new Blob([pngHeader(9000, 9000)], { type: "image/png" });
  const { importer } = fakeTesseract();
  await assert.rejects(recognizeScreenshot(huge, () => {}, { importer }), (error) => error.message === OCR_ERRORS.tooLarge);
  assert.equal(decodes, 0);
});

test("a hanging setParameters call is bounded and the worker is still released", async (t) => {
  resetTesseractApiForTests();
  const browser = installFakeBrowser();
  let terminated = 0;
  const api = { createWorker: async () => ({ setParameters: () => new Promise(() => {}), recognize: async () => ({ data: { blocks: [] } }), terminate: async () => { terminated += 1; } }) };
  const controller = new AbortController();
  const pending = recognizeScreenshot(file, (phase) => { if (/Starting OCR worker/.test(phase)) setTimeout(() => controller.abort(), 20); }, { importer: async () => api, signal: controller.signal });
  await assert.rejects(pending, OcrCancelledError);
  assert.equal(terminated, 1);
  assert.equal(browser.liveCanvases, 0);
  assert.equal(browser.bitmapOpen, 0);
});
