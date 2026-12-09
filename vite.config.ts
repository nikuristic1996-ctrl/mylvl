import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const processEnvironment = (globalThis as typeof globalThis & {
  process?: { env?: Record<string, string | undefined> };
}).process?.env ?? {};

export default defineConfig({
  define: {
    __MYLVL_BUILD_COMMIT__: JSON.stringify(processEnvironment.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? "local"),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "mylvl — Real-Life RPG",
        short_name: "mylvl",
        description: "Turn your movement into momentum.",
        start_url: "/",
        scope: "/",
        theme_color: "#0d0f14",
        background_color: "#0d0f14",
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
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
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
});

