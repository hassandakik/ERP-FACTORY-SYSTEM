// build: 2026-07-29
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { execFileSync } from "node:child_process";
import { readReleaseHistory } from "./scripts/lib/releaseNotes.mjs";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";
import { offlineWorkspacePlugin } from "./build/viteOfflineWorkspacePlugin.ts";
import { cssColorMixPlugin } from "./build/viteCssColorMixPlugin.ts";
import { initialChunkAuditPlugin } from "./build/viteInitialChunkAuditPlugin.ts";
import { releaseBuildInfoPlugin } from "./build/viteReleaseBuildInfoPlugin.ts";
import { compactTranslationsPlugin } from "./build/viteCompactTranslationsPlugin.ts";
import { fortuneSheetNoEvalPlugin } from "./build/viteFortuneSheetNoEvalPlugin.ts";
import {
  bundleBudgetPlugin,
  DEFAULT_CHUNK_BUDGET_KB,
  isBundleBudgetWarningSuppressible,
} from "./build/viteBundleBudgetPlugin.ts";

// `vite build` produces the production artifact, so it must be a production
// build regardless of the NODE_ENV the surrounding job happens to export. CI
// runs the whole job under NODE_ENV=test; without this, Vite kept that value,
// built the client in development mode — unminified, dev React — and the build
// exceeded the heap ceiling before it could finish.
//
// This has to be a build-only plugin rather than a module-level assignment.
// server/index.ts imports server/vite.ts, which imports this file, so anything
// this module does on evaluation also happens to the dev server: pinning
// NODE_ENV there would make `app.get("env")` production, skip the Vite
// middleware branch, and serve dist/public — a stale build, or none at all.
// `apply: "build"` scopes it to the build, and the config hook runs before Vite
// resolves `isProduction`, which is the value that decides dev versus
// production React.
const productionNodeEnvPlugin = {
  name: "pin-production-node-env",
  apply: "build" as const,
  config() {
    process.env.NODE_ENV = "production";
  },
};

function releaseCommit(): string {
  const provided = process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA;
  if (provided) return provided;
  try { return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(); }
  catch { return ""; }
}

export default defineConfig({
  plugins: [
    productionNodeEnvPlugin,
    releaseBuildInfoPlugin({
      readHistory: () => readReleaseHistory(import.meta.dirname),
      resolveInfo: () => ({
        version: readReleaseHistory(import.meta.dirname)[0].version,
        commit: releaseCommit(),
        builtAt: new Date().toISOString(),
      }),
    }),
    cssColorMixPlugin(),
    offlineWorkspacePlugin(),
    fortuneSheetNoEvalPlugin(),
    compactTranslationsPlugin(),
    initialChunkAuditPlugin(),
    bundleBudgetPlugin(),
    react(),
    runtimeErrorOverlay(),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer(),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
    // Keep React and its renderer on the same module instance when lazy
    // remote-support chunks are reloaded by Vite. Without this, a resolved
    // path variation can produce the classic invalid-hook-call warning.
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    // Chunks refer to each other by a stable name that index.html maps to the
    // hashed file. Without it a hash change spreads to every importer, so a
    // two-line change renamed about 360 of 970 files and browsers downloaded
    // them all again after each release. The map is an inline script, allowed in
    // the CSP by its hash (server/security/importMapScriptSource.ts).
    chunkImportMap: true,
    // Vite 8 changed the default CSS minifier from esbuild to Lightning CSS.
    // Tailwind 3 can emit inert pseudo-element selector combinations from our
    // custom utility layer that browsers/esbuild tolerate but Lightning CSS
    // rejects during minification. Keep the Vite 6 CSS-minification behavior
    // while the application remains on Tailwind 3.
    cssMinify: "esbuild",
    // The frontend bundle-size budget lives in build/viteBundleBudgetPlugin.ts
    // and fails the build when any chunk or startup graph exceeds it. Vite's
    // warning limit is the same default per-chunk budget. The few chunks that
    // are large by design (spreadsheet/export vendors, the non-English
    // translator) carry their own named ceilings there instead of a raised
    // global limit.
    chunkSizeWarningLimit: DEFAULT_CHUNK_BUDGET_KB,
    rollupOptions: {
      // Vite's generic "Some chunks are larger than ..." warning only ever
      // lists the budget's named exceptions: any other oversize chunk has
      // already failed the build in bundleBudgetPlugin, which reports each
      // chunk against its own ceiling. Drop that one redundant warning so the
      // build output stays actionable; every other warning passes through.
      onLog(level, log, defaultHandler) {
        if (level === "warn" && isBundleBudgetWarningSuppressible(log)) return;
        defaultHandler(level, log);
      },
      output: {
        // Named chunks, as prioritised groups. A group also captures the
        // dependencies of its modules, so the core vendors (React, TanStack
        // Query, routing) carry the highest priority: otherwise a lazy group
        // that depends on React (the spreadsheet editor, react-hook-form) can
        // capture React and become a static import of the entry.
        //
        // Radix, lucide icons, react-hook-form and zod are deliberately not
        // forced into named vendor chunks. A named chunk is all-or-nothing, so
        // the former "ui-vendor"/"form-vendor" made the login page load every
        // icon and Radix primitive used anywhere in the app, plus
        // react-hook-form and zod's locale catalogs. The bundler now splits
        // them by the chunks that import them.
        //
        // Do not force all i18n modules into one shared chunk either. English
        // startup only needs the small applicationTranslations core; non-English
        // locale catalogs and the DOM translator follow their dynamic import
        // boundaries and stay out of the English boot path.
        //
        // Do not force Recharts/D3 or jsPDF into named chunks: dynamic import
        // boundaries own them, and a named chunk can become a static
        // dependency of shared application chunks.
        codeSplitting: {
          groups: [
            { name: "react-vendor", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 100 },
            { name: "query-vendor", test: /node_modules[\\/]@tanstack[\\/]/, priority: 90 },
            { name: "routing-vendor", test: /node_modules[\\/]wouter[\\/]/, priority: 80 },
            // date-fns is split by the chunks that use it, so a shell does not load the date
            // functions of every page in the app.
            { name: "date-vendor", test: /node_modules[\\/]date-fns[\\/]/, priority: 80, entriesAware: true, entriesAwareMergeThreshold: 16_000 },
            // zod is split by the chunks that use it (entriesAware), so the
            // login page gets only the validators it needs and the full
            // library is not merged into the Drizzle schema chunk.
            { name: "zod-vendor", test: /node_modules[\\/]zod[\\/]/, priority: 70, entriesAware: true, entriesAwareMergeThreshold: 16_000 },
            // Keep these data-only catalogs parallel-loadable with the lazy DOM translator,
            // without placing them in the English startup graph or changing lookup priority.
            {
              name: "interface-translator-catalogs",
              test: /[\\/]client[\\/]src[\\/]i18n[\\/]data[\\/](backendMessagesPhase7Translations|wave8ReleaseTranslations)\.json$/,
              includeDependenciesRecursively: false,
            },
            // Company switching uses this small state module without loading label printing.
            { name: "label-banner-company-scope", test: /[\\/]client[\\/]src[\\/]lib[\\/]labelBannerCompanyState\.ts$/, priority: 21, includeDependenciesRecursively: false },
            // Label printing uses these startup modules too; without their own chunk it captures them
            // and the label code becomes part of every page's first load.
            {
              name: "startup-text",
              test: /(client[\\/]src[\\/](i18n[\\/](moduleCatalog|interfaceLanguageStore)\.ts|i18n[\\/]catalog[\\/]shell\.(ts|en\.json)|lib[\\/]api[\\/]erpEndpoints\.ts)|shared[\\/](i18n[\\/]messageFormat|applicationLanguageContract)\.ts|vite[\\/]preload-helper\.js)$/,
              priority: 21,
              includeDependenciesRecursively: false,
            },
            { name: "label-printing", test: /[\\/]client[\\/]src[\\/]lib[\\/]labelHtml\.ts$/, priority: 20 },
            { name: "fortune-sheet-vendor", test: /node_modules[\\/]@fortune-sheet[\\/]/, priority: 10 },
            { name: "xlsx-vendor", test: /node_modules[\\/](xlsx|xlsx-js-style)[\\/]/, priority: 10 },
            { name: "exceljs-vendor", test: /node_modules[\\/]exceljs[\\/]/, priority: 10 },
            { name: "html2canvas-vendor", test: /node_modules[\\/](html2canvas|html2canvas-pro)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
  server: {
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});