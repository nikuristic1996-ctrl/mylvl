import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateOcrPassDimensions, loadTesseractApi, MAX_DECODED_PIXELS, OCR_ASSETS, OCR_ERRORS, OcrCancelledError,
  recognizeScreenshot, resetTesseractApiForTests, withOcrTimeout,
} from "../src/screenshotOcr.ts";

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
