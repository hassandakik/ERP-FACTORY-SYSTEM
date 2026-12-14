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

// These mutable image URLs must consult label_design_colors before any bundled file.
const LABEL_BANNER_PATH = /^\/labels\/hmd-[a-z0-9-]+\.jpg$/i;

export function serveProductionStaticAssets(app: Express, distPath: string = builtClientPath()): void {
  // Serve static assets with cache control
  const staticAssets = express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith("index.html") || filePath.endsWith("sw.js") || filePath.endsWith("manifest.json")) {
          // Never cache index.html, sw.js, or manifest — must always be fresh
          res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
          res.setHeader("Pragma", "no-cache");
          res.setHeader("Expires", "0");
        } else {
          // Allow long-term caching for hashed assets
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    });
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

  // Only after the database-backed banner route declines a request may the
  // bundled default be served. Never cache mutable artwork for a year.
  const defaultBanners = express.static(distPath, {
    etag: false,
    lastModified: false,
    setHeaders: (res) => res.setHeader("Cache-Control", "no-store"),
  });
  app.use((req, res, next) => {
    if (!LABEL_BANNER_PATH.test(req.path)) return next();
    res.setHeader("Cache-Control", "no-store");
    return defaultBanners(req, res, (error) => {
      if (error) return next(error);
      res.status(404).end();
    });
  });

  // Fallback to index.html with no-cache headers (SPA routing)
  app.use("/{*splat}", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
