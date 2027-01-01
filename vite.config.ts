import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { nativeConfig } from "./src/native/config.ts";
import { nativeMedia } from "./native/media/vitePlugin.ts";

const processEnvironment = (globalThis as typeof globalThis & {
  process?: { env?: Record<string, string | undefined> };
}).process?.env ?? {};

/**
 * Phase 7.2c: the language catalogs are separate chunks loaded by main.tsx before the first render. To
 * avoid a request waterfall (app bundle → catalog), index.html gets a tiny inline script that reads the
 * saved language (same key and default as src/i18n/i18n.ts) and adds a modulepreload for exactly that
 * catalog, so it downloads in parallel with the app bundle. The other language is not downloaded.
 */
function preloadSavedLanguageCatalog(): Plugin {
  const catalogs = { "de-CH": "/src/i18n/catalog.de-CH.ts", en: "/src/i18n/catalog.en.ts" };
  return {
    name: "mylvl-preload-saved-language-catalog",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, context) {
        const files: Record<string, string> = {};
        for (const output of Object.values(context.bundle ?? {})) {
          if (output.type !== "chunk" || !output.facadeModuleId) continue;
          for (const [locale, source] of Object.entries(catalogs)) {
            if (output.facadeModuleId.replace(/\\/g, "/").endsWith(source)) files[locale] = output.fileName;
          }
        }
        if (!files["de-CH"] || !files.en) throw new Error("Language catalog chunks not found; check src/i18n/i18n.ts.");
        const script = `(function(){var l;try{l=localStorage.getItem("mylvl.locale")}catch(e){}` +
          `var f=${JSON.stringify(files)}[l==="en"?"en":"de-CH"],k=document.createElement("link");` +
          `k.rel="modulepreload";k.crossOrigin="";k.href="/"+f;document.head.appendChild(k)})()`;
        return [{ tag: "script", children: script, injectTo: "head" }];
      },
    },
  };
}

/** Long-lived vendor chunks: app deploys do not change their hashes, so returning visitors keep them cached. */
function vendorChunk(id: string): string | undefined {
  const path = id.replace(/\\/g, "/");
  if (!path.includes("/node_modules/")) return undefined;
  if (/\/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom)\//.test(path)) return "vendor-react";
  // Without a Supabase URL (local demo build) supabase-js is tree-shaken away; no empty chunk then.
  if (/\/node_modules\/@supabase\//.test(path) && processEnvironment.VITE_SUPABASE_URL) return "vendor-supabase";
  return undefined;
}

/**
 * `--mode native` builds the web part of the iOS/Android app into dist-native (docs/MOBILE_NATIVE.md): the platform
 * seam resolves to src/native, there is no service worker, and only an explicit demo build contains the demo backend.
 * Every other mode is the PWA exactly as before.
 */
function nativeAliases(environment: Record<string, string | undefined>) {
  const demo = nativeConfig(environment).profile === "demo"; // also rejects missing profiles and secret keys
  const file = (path: string) => decodeURIComponent(new URL(path, import.meta.url).pathname);
  return { "#platform": file("./src/native/index.tsx"), "#demo-backend": file(demo ? "./native/demo/demoBackend.ts" : "./src/native/noDemo.ts") };
}

export default defineConfig(({ mode }) => ({
  ...(mode === "native" ? { resolve: { alias: nativeAliases(processEnvironment) } } : {}),
  build: {
    ...(mode === "native" ? { outDir: "dist-native" } : {}),
    rollupOptions: {
      output: { manualChunks: vendorChunk },
    },
  },
  define: {
    __MYLVL_BUILD_COMMIT__: JSON.stringify((processEnvironment.VERCEL_GIT_COMMIT_SHA ?? processEnvironment.MYLVL_NATIVE_COMMIT)?.slice(0, 12) ?? "local"),
  },
  plugins: [
    ...(mode === "native" ? [nativeMedia(nativeConfig(processEnvironment).url)] : []),
    react(),
    tailwindcss(),
    preloadSavedLanguageCatalog(),
    VitePWA({
      disable: mode === "native",
      registerType: "prompt",
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "CP – Coach Peki",
        short_name: "CP",
        description: "CP – Coach Peki: your fitness RPG with a training coach.",
        start_url: "/",
        scope: "/",
        theme_color: "#0f1423",
        background_color: "#0f1423",
        display: "standalone",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
          {
            src: "/icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        // webp: the approved CP character art (Phase 8.4a), so Home and the avatar editor show them offline.
        globPatterns: ["**/*.{js,css,html,svg,png,webp,woff2}"],
        navigateFallback: "index.html",
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // OCR engine and language data come from versioned (immutable) jsDelivr
        // URLs. Caching them lets screenshot OCR work offline after the first
        // successful use; manual entry never depends on them.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/npm\/(?:tesseract\.js@6\.0\.1|tesseract\.js-core@v6\.0\.0|@tesseract\.js-data\/(?:eng|deu)\/4\.0\.0_best_int)\//,
            handler: "CacheFirst",
            options: {
              cacheName: "mylvl-ocr-engine-v6",
              expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 180 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
}));
