import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { VitePWA } from "vite-plugin-pwa";
import { prerenderPublicPages } from "./scripts/vite-plugin-prerender";
import { precacheFiles, trimPrecache, type ManifestChunk } from "./scripts/precache-plan";
import { existsSync, readFileSync } from "node:fs";

// https://vitejs.dev/config/
export default defineConfig(() => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    // Public pages (landing, about, pricing...) as static HTML that hydrates;
    // see src/lib/prerender.ts. Must come before VitePWA so the service
    // worker precaches the pre-rendered files.
    prerenderPublicPages({ root: __dirname, ssrPlugins: [react()] }),
    VitePWA({
      registerType: "autoUpdate",
      // The registration script only waits for window "load" anyway; as a
      // plain <script> in <head> it held up the first paint of the
      // pre-rendered pages for nothing.
      injectRegister: "script-defer",
      // og-image.png is only for link previews (crawlers): not precached.
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        // Stable install identity so updates/re-installs are recognised
        // as the same app rather than spawning a duplicate entry.
        id: "/",
        name: "Womanie - Women's Health Companion",
        short_name: "Womanie",
        description: "Personalized health tracking that adapts to every stage of your reproductive journey",
        // Surfaces the app under the right sections in install dialogs /
        // app catalogues.
        categories: ["health", "medical", "lifestyle"],
        theme_color: "#F7ECE9",
        background_color: "#F7ECE9",
        display: "standalone",
        orientation: "portrait",
        scope: "/",
        // The installed app opens her dashboard when signed in, the landing
        // page when signed out (src/pages/AppStart.tsx). id stays "/", so
        // installed copies remain the same app.
        start_url: "/start",
        // Real PNG icons generated from the brand mark (public/*.png).
        // SVG stays as the scalable "any" icon; the 192/512 PNGs satisfy
        // the Android install prompt + Lighthouse, and the 512 doubles as
        // the maskable icon (full-bleed gradient, heart inside the safe zone).
        icons: [
          {
            src: "/favicon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any",
          },
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
        // PWA shortcuts — long-press the home-screen icon (Android)
        // or right-click the desktop install (Chromium) and these
        // surface. Picks the four destinations a mobile user most
        // often opens the app to reach.
        shortcuts: [
          {
            name: "Ask AI",
            short_name: "Ask",
            description: "Open the AI health assistant",
            url: "/dashboard/ai-doctor",
          },
          {
            name: "Medical records",
            short_name: "Records",
            description: "Open your uploaded medical documents",
            url: "/dashboard/medical-history",
          },
          {
            name: "Appointments",
            short_name: "Visits",
            description: "Manage upcoming and past appointments",
            url: "/dashboard/appointments",
          },
          {
            name: "Settings",
            short_name: "Settings",
            description: "Mode, profile, and personal info",
            url: "/dashboard/settings",
          },
        ],
      },
      workbox: {
        // Phone reminders: push + notification-tap handlers (public/push-sw.js).
        importScripts: ["/push-sw.js"],
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // Bundled illustrations/photos (pregnancy week art ~0.9 MB each,
        // About-page photos, the social-share image) are NOT precached: they
        // made the install download ~14 MB over mobile data for pictures
        // most users never open. They are cached on first view instead
        // (runtimeCaching below), so they still work offline once seen.
        // The latin-ext font subsets (~88 KB) only download when text holds a
        // glyph in their unicode-range (no app copy does; a user-typed name
        // might): fetched on demand and cached on first use (runtimeCaching).
        globIgnores: ["**/node_modules/**/*", "assets/*.{png,jpg,jpeg,webp}", "og-image.png", "fonts/*-latin-ext*.woff2"],
        // index.html is the pre-rendered landing page now; every route that
        // is not pre-rendered (dashboard, doctor area, auth...) opens the
        // empty app shell, exactly as before. "/" and "/about" etc. are
        // answered from the precache by their own files first.
        navigateFallback: "app.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/~oauth/],
        // Only the JS the patient screens need is precached (scripts/
        // precache-plan.ts; Home and the Stage tab with every card): the
        // doctor/admin area, print pages, onboarding and other pages' lazy
        // tabs are cached on first use by the "womanie-chunks" rule below.
        manifestTransforms: [
          (entries) => {
            const file = path.resolve(__dirname, "dist/.vite/manifest.json");
            if (!existsSync(file)) {
              return { manifest: entries, warnings: ["precache-plan: no build manifest, precaching every chunk"] };
            }
            const manifest = JSON.parse(readFileSync(file, "utf8")) as Record<string, ManifestChunk>;
            return { manifest: trimPrecache(entries, precacheFiles(manifest)), warnings: [] };
          },
        ],
        runtimeCaching: [
          {
            // Code chunks not in the precache (see manifestTransforms): file
            // names carry a content hash, so a cached copy never goes stale.
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && url.pathname.startsWith("/assets/") && url.pathname.endsWith(".js"),
            handler: "CacheFirst",
            options: {
              cacheName: "womanie-chunks",
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 90 },
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && url.pathname.startsWith("/assets/") && /\.(png|jpe?g|webp)$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "womanie-images",
              expiration: { maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 180 },
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/fonts/"),
            handler: "CacheFirst",
            options: {
              cacheName: "womanie-fonts",
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            // Google Fonts stylesheet is render-blocking: serve the cached
            // copy instantly on app start, refresh it in the background.
            urlPattern: ({ url }) => url.origin === "https://fonts.googleapis.com",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "google-fonts-stylesheets" },
          },
          {
            urlPattern: ({ url }) => url.origin === "https://fonts.gstatic.com",
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts-webfonts",
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    // dist/.vite/manifest.json: the chunk graph scripts/check-bundle-size.mjs
    // reads to measure first-load JS per route (not served, not precached).
    manifest: true,
    rollupOptions: {
      external: ['@niceplugins/capacitor-healthkit'],
      output: {
        // Split the stable, rarely-changing vendor libraries into their
        // own long-cached chunks. Two wins for the phone app on cellular:
        // (1) the main entry shrinks (it was ~500 KB), so first paint is
        // faster; (2) shipping an app-code change no longer busts the
        // React/Radix/chart bundles, so returning users re-download only
        // what actually changed. Grouped by family to avoid a waterfall
        // of dozens of tiny requests.
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          // Tiny helpers the app shell imports too (cn() -> clsx). Left
          // unassigned, Rollup pulls a manual chunk's dependencies INTO that
          // chunk, so clsx landed in "charts" and every first paint
          // downloaded + parsed all of recharts (~110 KB gzip) just for it.
          if (id.includes("/node_modules/clsx/") || id.includes("/node_modules/tailwind-merge/")) {
            return "ui-vendor";
          }
          if (id.includes("recharts") || id.includes("/d3-") || id.includes("victory-vendor")) {
            return "charts";
          }
          if (
            id.includes("/node_modules/react-dom/") ||
            id.includes("/node_modules/react-router") ||
            id.includes("/node_modules/react/") ||
            id.includes("/node_modules/scheduler/")
          ) {
            // (anchored on /node_modules/ so @sentry/react is not swept in)
            return "react-vendor";
          }
          // Radix / cmdk / vaul are NOT grouped any more: as one forced
          // "ui-vendor" chunk, every first paint (even the landing page)
          // downloaded Select, Menu, ScrollArea, RadioGroup... (~470 KB raw).
          // Left to Rollup, each component ships with the screens that use it.
        },
      },
    },
  },
  test: {
    // Pure-logic tests (cycle math, lab interpretation, api utils) run in
    // the fast node environment by default. Component tests — file suffix
    // .test.tsx under src/ — opt into jsdom via environmentMatchGlobs so
    // they get a DOM without slowing down the node suite.
    environment: "node",
    environmentMatchGlobs: [["src/**/*.test.tsx", "jsdom"]],
    setupFiles: ["./src/test/setup.ts"],
    include: [
      "src/**/*.{test,spec}.{ts,tsx}",
      // The api/ layer is pure-Node serverless handlers; its dependency-free
      // utils (lab title/unit normalisation, etc.) are worth unit-testing too.
      "api/**/*.{test,spec}.{ts,tsx}",
      // Operational scripts with pure logic (e.g. db-verify-copy.mjs).
      "scripts/*.{test,spec}.ts",
    ],
    // Playwright end-to-end specs run with `npm run e2e`, never in vitest.
    exclude: ["**/node_modules/**", "e2e/**"],
  },
}));
