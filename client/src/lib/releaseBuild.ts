/**
 * Release version and build identity for the sidebar and release dialog.
 *
 * The build writes these into a <meta name="dakzo-release"> tag in index.html
 * (see build/viteReleaseBuildInfoPlugin.ts) instead of compiling them into a
 * JavaScript chunk. index.html is never cached, so the values always describe
 * the build the browser actually loaded, and a deploy that only changes the
 * version or commit leaves every hashed chunk byte-identical: browsers keep
 * their cached assets and open tabs do not hit missing-chunk reloads.
 */
export type ReleaseBuild = { version: string; commit: string; builtAt: string };

declare const __DAKZO_RELEASE_VERSION__: string | undefined;

const RELEASE_META_NAME = "dakzo-release";

function readMeta(): Partial<ReleaseBuild> | null {
  if (typeof document === "undefined") return null;
  const content = document.querySelector<HTMLMetaElement>(`meta[name="${RELEASE_META_NAME}"]`)?.content;
  if (!content) return null;
  try {
    const parsed: unknown = JSON.parse(content);
    return parsed && typeof parsed === "object" ? (parsed as Partial<ReleaseBuild>) : null;
  } catch {
    return null;
  }
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

export function readReleaseBuild(): ReleaseBuild {
  const meta = readMeta();
  // Test runners have no built index.html; their config defines the version.
  const fallbackVersion = typeof __DAKZO_RELEASE_VERSION__ === "undefined" ? "" : __DAKZO_RELEASE_VERSION__;
  return {
    version: text(meta?.version) || fallbackVersion || "—",
    commit: text(meta?.commit),
    builtAt: text(meta?.builtAt),
  };
}

/** The release history file is unhashed; the version query keeps every cache honest. */
export function releaseHistoryUrl(build: ReleaseBuild = readReleaseBuild()): string {
  return `/release-history.json?v=${encodeURIComponent(build.version)}&b=${encodeURIComponent(build.commit.slice(0, 12))}`;
}

export type ReleaseHistoryEntry = { version: string; date: string; changes: string[]; buildCommit?: string };

function isReleaseHistory(value: unknown): value is ReleaseHistoryEntry[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (entry) =>
        entry &&
        typeof entry.version === "string" &&
        typeof entry.date === "string" &&
        Array.isArray(entry.changes) &&
        entry.changes.every((change: unknown) => typeof change === "string")
    )
  );
}

export async function fetchReleaseHistory(signal?: AbortSignal): Promise<ReleaseHistoryEntry[]> {
  const build = readReleaseBuild();
  const response = await fetch(releaseHistoryUrl(build), { credentials: "omit", cache: "no-store", signal });
  if (!response.ok) throw Object.assign(new Error("release-history-http"), { status: response.status });
  const body: unknown = await response.json();
  if (!isReleaseHistory(body)) throw new Error("release-history-invalid-shape");
  if (body[0].version !== build.version || (build.commit && body[0].buildCommit !== build.commit)) {
    throw new Error("release-history-build-mismatch");
  }
  return body;
}
