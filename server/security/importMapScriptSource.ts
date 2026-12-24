import { createHash } from "node:crypto";
import fs from "node:fs";

const IMPORT_MAP_SCRIPT = /<script type="importmap"[^>]*>([\s\S]*?)<\/script>/g;

/**
 * CSP sources ('sha256-…') for the import map in the built index.html.
 *
 * The build writes the map of chunk names to hashed files as an inline script,
 * and script-src allows no inline script. Its hash allows exactly that text and
 * nothing else. A build without a map, or no build at all, adds no source.
 */
export function importMapScriptSources(indexHtmlPath: string): string[] {
  if (!fs.existsSync(indexHtmlPath)) return [];
  const html = fs.readFileSync(indexHtmlPath, "utf8");
  return [...html.matchAll(IMPORT_MAP_SCRIPT)].map(
    ([, content]) => `'sha256-${createHash("sha256").update(content, "utf8").digest("base64")}'`
  );
}
