import { cpSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin, ResolvedConfig } from "vite";

const FILES = fileURLToPath(new URL("./files", import.meta.url));
const local = (path: string) => `new URL("/media/${path}", location.href).href`;

/** Source text → replacement. The web app keeps its versioned CDN addresses; the shared sources stay unchanged. */
const REWRITES: Record<string, Array<[string, string]>> = {
  "/src/features/import/screenshotOcr.ts": [
    [`"https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.esm.min.js"`, local("ocr/tesseract.esm.min.js")],
    [`"https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js"`, local("ocr/worker.min.js")],
    [`"https://cdn.jsdelivr.net/npm/tesseract.js-core@v6.0.0"`, local("ocr")],
    // Same language data as the web app, unpacked and read from the app instead of a second copy in IndexedDB.
    ["corePath: OCR_ASSETS.core,", `corePath: OCR_ASSETS.core, langPath: ${local("ocr")}, gzip: false, cacheMethod: "none", workerBlobURL: false,`],
  ],
  "/src/features/camera/poseRuntime.ts": [
    ["`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/vision_bundle.mjs`", local("pose/vision_bundle.mjs")],
    ["`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VERSION}/wasm`", local("pose/wasm")],
    [`"https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task"`, local("pose/pose_landmarker_lite.task")],
  ],
};

export function useLocalMedia(code: string, path: string): string {
  let result = code;
  for (const [from, to] of REWRITES[path] ?? []) {
    // A changed address or version must stop the build, never silently bring the CDN back into the app.
    if (result.split(from).length !== 2) throw new Error(`${path}: expected exactly once: ${from}. Update native/media.`);
    result = result.replace(from, () => to);
  }
  return result;
}

/**
 * The app may only talk to itself and, outside the demo, to its Supabase project. Among others this stops the usage
 * metrics the MediaPipe library sends to Google (its README, "Privacy Notice").
 */
export function contentSecurityPolicy(supabaseUrl: string | null): string {
  // WKWebView does not match the custom iOS scheme with 'self' in every version.
  const app = "'self' capacitor://localhost";
  const server = supabaseUrl ? ` ${new URL(supabaseUrl).origin}` : "";
  return [
    `default-src ${app}`, `script-src ${app} 'unsafe-inline' 'unsafe-eval' blob:`, `worker-src ${app} blob:`, `style-src ${app} 'unsafe-inline'`,
    `img-src ${app} data: blob:`, `font-src ${app} data:`, `media-src ${app} blob: mediastream:`, `connect-src ${app} data: blob:${server}`,
    "object-src 'none'", "base-uri 'self'", "form-action 'none'",
  ].join("; ");
}

/** Native builds only: OCR and pose recognition come from the app package, and no other address can be reached. */
export function nativeMedia(supabaseUrl: string | null): Plugin {
  let config: ResolvedConfig;
  const rewritten = new Set<string>();
  return {
    name: "mylvl-native-media",
    apply: "build",
    enforce: "pre",
    configResolved(resolved) { config = resolved; },
    transform(code, id) {
      const path = Object.keys(REWRITES).find((name) => id.replace(/\\/g, "/").endsWith(name));
      if (!path) return null;
      rewritten.add(path);
      return { code: useLocalMedia(code, path), map: null };
    },
    transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: contentSecurityPolicy(supabaseUrl) }, injectTo: "head-prepend" }],
    closeBundle() {
      if (rewritten.size !== Object.keys(REWRITES).length) throw new Error("OCR or pose sources moved. Update native/media.");
      if (!existsSync(`${FILES}/stamp`)) throw new Error("Run node native/media/fetch.mjs first.");
      cpSync(FILES, `${config.root}/${config.build.outDir}/media`, { recursive: true, filter: (source) => !source.endsWith("/stamp") });
    },
  };
}
