/// <reference types="vitest" />
/// <reference types="vite/client" />
/// <reference types="node" />

import react from "@vitejs/plugin-react";
import path from "path";
import { defineConfig, loadEnv } from "vite";
import checker from "vite-plugin-checker";
import { VitePWA } from "vite-plugin-pwa";
import chunks from "./config/chunks.ts";
import overrideEnv from "./config/configReader.ts";

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd());

  if (command === "serve") {
    overrideEnv(env);
  }

  const target = env.VITE_PROXY_URL;
  const ws = env.VITE_ALLOW_WEBSOCKET === "true";
  const secure = env.VITE_PROXY_SECURE === "true";

  const imagesFolder = mode === "development" ? "public/images" : "images";

  return {
    plugins: [
      react(),
      checker({
        typescript: true,
        enableBuild: false,
      }),
      VitePWA({
        workbox: {
          // Flask injects session-specific values into the shell on each request.
          navigateFallback: null,
          // Cache only requested code. Never prefetch all routes during setup.
          globIgnores: ["index.html", "assets/**/*.js", "assets/**/*.css"],
          runtimeCaching: [
            {
              urlPattern: ({ url, sameOrigin, request }) =>
                sameOrigin &&
                ["script", "style"].includes(request.destination) &&
                /\/assets\/[^?]*-[\w-]{8}\.(?:js|css)$/.test(url.pathname),
              handler: "CacheFirst",
              options: {
                cacheName: "sublexarr-bundles",
                expiration: { maxEntries: 120, maxAgeSeconds: 30 * 24 * 3600 },
                cacheableResponse: { statuses: [200] },
              },
            },
          ],
        },
        registerType: "autoUpdate",
        includeAssets: [
          `${imagesFolder}/sublexarr.svg`,
          `${imagesFolder}/apple-touch-icon-180x180.png`,
        ],
        manifest: {
          name: "Sublexarr",
          short_name: "Sublexarr",
          description:
            "Manage, translate and convert subtitles for your Sonarr and Radarr libraries.",
          theme_color: "#087d73",
          icons: [
            {
              src: `${imagesFolder}/pwa-64x64.png`,
              sizes: "64x64",
              type: "image/png",
            },
            {
              src: `${imagesFolder}/pwa-192x192.png`,
              sizes: "192x192",
              type: "image/png",
            },
            {
              src: `${imagesFolder}/pwa-512x512.png`,
              sizes: "512x512",
              type: "image/png",
            },
          ],
        },
        devOptions: {
          enabled: mode === "development",
        },
      }),
    ],
    css: {
      preprocessorOptions: {
        scss: {
          api: "modern-compiler",
          loadPaths: [path.resolve(import.meta.dirname, "src/assets")],
          additionalData: `
            @use "mantine" as mantine;
            @use "bazarr" as bazarr;
          `,
        },
      },
    },
    base: "./",
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "./src"),
      },
    },
    build: {
      manifest: true,
      sourcemap: mode === "development",
      outDir: "./build",
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          manualChunks: chunks,
        },
        external: [
          "fsevents",
          "path",
          "process",
          "perf_hooks",
          "fs/promises",
          "node:path",
          "node:process",
          "node:perf_hooks",
          "node:fs/promises",
        ],
      },
    },
    test: {
      globals: true,
      environment: "happy-dom",
      setupFiles: "./src/tests/setup.tsx",
      pool: "threads",
      fsModuleCache: false,
    },
    server: {
      proxy: {
        "^/(api|system|images|test|bazarr.log)/.*": {
          target,
          // Keep the browser's Host so the Socket.IO origin check sees the same host as the Origin header.
          changeOrigin: false,
          secure,
          ws,
        },
      },
      host: true,
      open: "/",
    },
  };
});
