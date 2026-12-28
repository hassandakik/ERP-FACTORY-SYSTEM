/**
 * Production static client serving.
 *
 * serveProductionStaticAssets serves the built SPA files from server/public
 * with proper cache headers and returns a hard 404 for missing /assets/* files
 * (so the index.html fallback is never served as JavaScript). server/index.ts
 * mounts it BEFORE the session middleware, so asset requests never read or
 * touch the session row. serveProductionClient, mounted after every route,
 * adds the JSON 404 for unknown /api paths and the index.html SPA fallback.
 */
import express from "express";
import type { Express } from "express";
import path from "path";
import fs from "fs";
import { mountReleaseHistoryRuntime } from "./releaseHistoryRuntime";

export function registerMissingApiJsonHandler(app: Express): void {
  app.use("/api", (_req, res) => {
    res.status(404).json({ code: "API_ROUTE_NOT_FOUND", message: "API endpoint not found" });
  });
}

function builtClientPath(): string {
  const distPath = path.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(`Could not find the build directory: ${distPath}, make sure to build the client first`);
  }
  return distPath;
}

// All label artwork is database-only. Never expose legacy files from a stale build.
const LABEL_BANNER_PATH = /^\/labels(?:\/|$)/i;

function noStore(res: express.Response): void {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}

export function serveProductionStaticAssets(app: Express, distPath: string = builtClientPath()): void {
  mountReleaseHistoryRuntime(app, distPath);
  // Serve static assets with cache control
  const staticAssets = express.static(distPath, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith("/asset-manifest.json") || filePath.endsWith("/release-history.json")) {
        res.setHeader("Cache-Control", "public, no-cache");
      } else if (filePath.endsWith("index.html") || filePath.endsWith("sw.js") || filePath.endsWith("manifest.json")) {
        // Never cache index.html, sw.js or the app manifest — must always be fresh
        noStore(res);
      } else {
        // Allow long-term caching for hashed assets
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      }
    },
  });
  // express.static ignores dot-directories, so /.well-known (security.txt) is mounted on its own.
  app.use("/.well-known", express.static(path.join(distPath, ".well-known"), { setHeaders: noStore }));
  app.use((req, res, next) => {
    if (LABEL_BANNER_PATH.test(req.path)) return next();
    return staticAssets(req, res, next);
  });

  // Return 404 for /assets/* that express.static didn't find.
  // This prevents the SPA index.html fallback from being served as JavaScript,
  // which would corrupt the service worker cache and cause MIME type errors in Safari.
  app.use("/assets", (_req, res) => {
    res.status(404).end();
  });
}

export function serveProductionClient(app: Express, distPath: string = builtClientPath()): void {
  // API routes must never fall through to the SPA's HTML index page. A missing
  // API route otherwise returns HTTP 200 + <!DOCTYPE html>, breaking JSON readers.
  registerMissingApiJsonHandler(app);

  // Missing artwork (including retired preview URLs) must never fall back to a bundled file or SPA HTML.
  app.use((req, res, next) => {
    if (!LABEL_BANNER_PATH.test(req.path)) return next();
    res.setHeader("Cache-Control", "no-store");
    return res.status(404).end();
  });

  // Fallback to index.html with no-cache headers (SPA routing)
  app.use("/{*splat}", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
