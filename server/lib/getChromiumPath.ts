// Extracted from ./parcelsAppScraper.ts
import { execSync } from "child_process";
import { existingStringPath } from "./puppeteerPath";
import { _require } from "./parcelsAppScraperBrowser";

/**
 * Returns the path to a usable Chromium binary, checking in order:
 *   1. PUPPETEER_EXECUTABLE_PATH env override
 *   2. System-installed chromium / chromium-browser / google-chrome (from Nix)
 *   3. Puppeteer's own downloaded Chrome binary
 */
export function getChromiumPath(): string | null {
  // 1. Explicit env override
  const envPath = existingStringPath(process.env.PUPPETEER_EXECUTABLE_PATH);
  if (envPath) return envPath;

  // 2. System Nix / PATH binaries
  for (const cmd of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"]) {
    try {
      const p = existingStringPath(execSync(`which ${cmd} 2>/dev/null`, { encoding: "utf8", timeout: 3000 }).trim());
      if (p) return p;
    } catch {
      /* not found, try next */
    }
  }

  // 3. Puppeteer bundled Chrome. Puppeteer 25+ returns a Promise here; this
  // synchronous availability probe intentionally ignores non-string candidates.
  try {
    const puppeteer = _require("puppeteer");
    const p = typeof puppeteer.executablePath === "function" ? puppeteer.executablePath() : "";
    const bundledPath = existingStringPath(p);
    if (bundledPath) return bundledPath;
  } catch {
    /* puppeteer not installed */
  }

  return null;
}
