import { readReleaseBuild } from "./releaseBuild";

/**
 * Whether the server already runs a newer build than the one this tab loaded.
 *
 * A page file that fails to load means one of two things: a deploy replaced the
 * build and the file is gone, or the connection dropped for a moment. Only the
 * first is solved by reloading; for the second a reload throws away the user's
 * place for nothing.
 */
const BUILD_CHECK_TIMEOUT_MS = 5_000;

let newerBuildSeen = false;

/** Recorded by the update notice as soon as a check reports a different build. */
export function markNewerBuildSeen(): void {
  newerBuildSeen = true;
}

export function isNewerBuildSeen(): boolean {
  return newerBuildSeen;
}

/**
 * Ask the server which build it runs. No answer means no reload: without a
 * connection the new page could not load either.
 */
export async function checkForNewerBuild(loadedCommit: string = readReleaseBuild().commit): Promise<boolean> {
  if (newerBuildSeen) return true;
  // A build without an identity cannot be compared; reload once, as before.
  if (!loadedCommit) return true;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), BUILD_CHECK_TIMEOUT_MS);
  try {
    const response = await fetch("/api/build-info", {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { version?: unknown };
    const served = typeof body.version === "string" ? body.version : "";
    if (!served || served === "dev") return false;
    // The server reports a shortened commit; the page carries the full one.
    if (loadedCommit.startsWith(served)) return false;
    newerBuildSeen = true;
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}
