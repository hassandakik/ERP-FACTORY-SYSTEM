import fs from "node:fs";
import type { Plugin } from "vite";

/**
 * Keeps per-deploy identity out of hashed JavaScript.
 *
 * The release version, Git commit and build time used to be compiled into a
 * chunk with `define`. Content hashes cascade through the import graph, so
 * that one chunk changed the hashes of hundreds of others on every deploy: each
 * release invalidated browser caches and broke chunk loading for open tabs.
 *
 * Instead:
 *   - index.html (never cached) carries <meta name="dakzo-release"> with the
 *     version, commit and build time;
 *   - the release history is emitted as an unhashed /release-history.json that
 *     the release dialog fetches with a version query.
 *
 * The hashed assets then depend only on application source, and two builds of
 * the same source with different commits produce identical asset files.
 */
export type ReleaseBuildInfo = { version: string; commit: string; builtAt: string };

export const RELEASE_HISTORY_FILE = "release-history.json";

type BundleEntry = { type: "chunk"; code: string } | { type: "asset"; source: string | Uint8Array };

/** Hashed files that contain the commit or build time of this build. */
export function findBuildIdentityInAssets(bundle: Record<string, BundleEntry>, info: ReleaseBuildInfo): string[] {
  const needles = [info.commit.length >= 12 ? info.commit.slice(0, 12) : "", info.builtAt].filter(Boolean);
  if (!needles.length) return [];
  return Object.entries(bundle)
    .filter(([fileName]) => fileName.startsWith("assets/"))
    .filter(([, entry]) => {
      const text = entry.type === "chunk" ? entry.code : typeof entry.source === "string" ? entry.source : "";
      return needles.some((needle) => text.includes(needle));
    })
    .map(([fileName]) => fileName);
}

export function releaseBuildInfoPlugin(options: { historyPath: string; resolveInfo: () => ReleaseBuildInfo }): Plugin {
  let info: ReleaseBuildInfo | null = null;
  const current = () => (info ??= options.resolveInfo());
  const history = () => fs.readFileSync(options.historyPath, "utf8");
  return {
    name: "dakzo-release-build-info",
    transformIndexHtml: {
      order: "pre",
      handler: () => [{ tag: "meta", attrs: { name: "dakzo-release", content: JSON.stringify(current()) }, injectTo: "head" }],
    },
    generateBundle(_options, bundle) {
      const leaked = findBuildIdentityInAssets(bundle, current());
      if (leaked.length) {
        this.error(
          `Per-deploy build identity leaked into hashed assets (${leaked.slice(0, 5).join(", ")}). ` +
            "Read it from readReleaseBuild() instead, or every deploy will change unrelated asset hashes."
        );
      }
      this.emitFile({ type: "asset", fileName: RELEASE_HISTORY_FILE, source: JSON.stringify(JSON.parse(history())) });
    },
    configureServer(server) {
      server.middlewares.use(`/${RELEASE_HISTORY_FILE}`, (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        res.end(history());
      });
    },
  };
}
