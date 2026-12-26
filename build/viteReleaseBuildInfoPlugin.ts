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
export type ReleaseBuildInfo = { version: string; commit: string; builtAt: string; syncing?: boolean; historyCommit?: string };

export const RELEASE_HISTORY_FILE = "release-history.json";
export const RELEASE_RUNTIME_FILE = ".release-runtime.json";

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

type ReleaseEntry = { version: string; date: string; changes: string[] };

type VerifiedSnapshot = { commit: string; history: ReleaseEntry[]; pending: string[] };

export function createReleaseBuildSnapshot(options: {
  readHistory: () => ReleaseEntry[];
  resolveInfo: (history: ReleaseEntry[]) => ReleaseBuildInfo;
  readPending?: () => string[];
  readFallback?: () => VerifiedSnapshot;
}) {
  let entries: ReleaseEntry[];
  let fallback: VerifiedSnapshot | undefined;
  try {
    entries = options.readHistory();
    if (!entries.length) throw new Error("Release history cannot be empty.");
  } catch (error) {
    if (!options.readFallback) throw error;
    fallback = options.readFallback();
    entries = fallback.history;
    console.warn("[release] Exact history is unavailable; deployment will continue with verified history and background synchronization.");
  }
  const info = options.resolveInfo(entries);
  if (info.version !== entries[0].version) throw new Error("Release build identity does not match its release notes.");
  if (fallback) {
    info.syncing = true;
    info.historyCommit = fallback.commit;
  }
  const first = fallback
    ? { ...entries[0], buildCommit: fallback.commit, installedCommit: info.commit, syncing: true }
    : { ...entries[0], buildCommit: info.commit };
  const history = JSON.stringify([first, ...entries.slice(1)]);
  const runtime = options.readPending && /^[a-f0-9]{40}$/.test(info.commit)
    ? JSON.stringify({
        installedCommit: info.commit,
        syncing: !!fallback,
        snapshot: fallback ?? { commit: info.commit, history: entries, pending: options.readPending() },
      })
    : undefined;
  return { info, history, runtime };
}

export function releaseBuildInfoPlugin(options: Parameters<typeof createReleaseBuildSnapshot>[0]): Plugin {
  let snapshot: ReturnType<typeof createReleaseBuildSnapshot> | undefined;
  const current = () => (snapshot ??= createReleaseBuildSnapshot(options));
  return {
    name: "dakzo-release-build-info",
    transformIndexHtml: {
      order: "pre",
      handler: () => [{ tag: "meta", attrs: { name: "dakzo-release", content: JSON.stringify(current().info) }, injectTo: "head" }],
    },
    generateBundle(_options, bundle) {
      const leaked = findBuildIdentityInAssets(bundle, current().info);
      if (leaked.length) {
        this.error(
          `Per-deploy build identity leaked into hashed assets (${leaked.slice(0, 5).join(", ")}). ` +
            "Read it from readReleaseBuild() instead, or every deploy will change unrelated asset hashes."
        );
      }
      this.emitFile({ type: "asset", fileName: RELEASE_HISTORY_FILE, source: current().history });
      const runtime = current().runtime;
      if (runtime) this.emitFile({ type: "asset", fileName: RELEASE_RUNTIME_FILE, source: runtime });
    },
    configureServer(server) {
      server.middlewares.use(`/${RELEASE_HISTORY_FILE}`, (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        res.end(current().history);
      });
    },
  };
}
