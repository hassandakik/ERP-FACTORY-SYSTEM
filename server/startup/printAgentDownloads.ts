import type { Express } from "express";
import path from "node:path";

// Separate from uploads and SPA serving. Only immutable release names and
// the signed current manifest may be fetched from the mounted release folder.
export function mountPrintAgentDownloads(app: Express, root = process.env.HMD_PRINT_AGENT_RELEASE_DIR) {
  app.use("/downloads/hmd-print-agent", (req, res) => {
    const manifest = req.path === "/manifest.json";
    const installer = /^\/HMD-Print-Agent-\d+\.\d+\.\d+\.exe$/.test(req.path);
    if (
      !root ||
      !path.isAbsolute(root) ||
      (!manifest && !installer) ||
      (req.method !== "GET" && req.method !== "HEAD")
    ) {
      res.sendStatus(404);
      return;
    }
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Cache-Control", manifest ? "no-store" : "public, max-age=31536000, immutable");
    if (installer) res.attachment(req.path.slice(1));
    res.sendFile(req.path.slice(1), { root, dotfiles: "deny", cacheControl: false }, (err) => {
      if (!err) return;
      if (res.headersSent) {
        res.destroy();
        return;
      }
      res.removeHeader("Content-Disposition");
      res.set("Cache-Control", "no-store").sendStatus(404);
    });
  });
}
