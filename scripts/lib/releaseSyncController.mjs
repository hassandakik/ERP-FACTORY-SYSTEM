import { advanceReleaseSnapshot, compareVersions, isVerifiedSnapshot, presentReleaseHistory } from "./releaseLedgerSync.mjs";

const newer = (a, b) => compareVersions(a.history[0].version, b.history[0].version) > 0;

/** One controller per installed build, independent of HTTP requests and database
 * availability. A verified snapshot is never relabeled as the installed commit. */
export function createReleaseSyncController(artifact, dependencies) {
  const { installedCommit, snapshot: checkpoint } = artifact;
  if (!isVerifiedSnapshot(checkpoint) || !/^[a-f0-9]{40}$/.test(installedCommit))
    throw new Error("Invalid release synchronization artifact.");
  const { load, save, advance = advanceReleaseSnapshot, onError = () => undefined } = dependencies;
  let current = checkpoint;
  let body = JSON.stringify(presentReleaseHistory(current, installedCommit));
  let inFlight = false, persisted = false, loaded = false;

  function publish(next) {
    current = next;
    body = JSON.stringify(presentReleaseHistory(current, installedCommit));
    persisted = false;
  }

  async function loadPrevious() {
    if (loaded || current.commit === installedCommit) return;
    try {
      const previous = await load();
      if (isVerifiedSnapshot(previous) && (previous.commit === installedCommit || newer(previous, current))) {
        publish(previous);
      }
      loaded = true;
    } catch (error) { onError(error); }
  }

  async function recover() {
    if (current.commit === installedCommit) return;
    let next = await advance(current, installedCommit);
    // A rollback or overlapping deployment may put an unrelated newer record
    // in the shared store. Only a proven first-parent ancestor can be replayed.
    if (!next && current.commit !== checkpoint.commit) next = await advance(checkpoint, installedCommit);
    if (!next) throw new Error("Verified release checkpoint is not an ancestor of the installed commit.");
    if (next.commit !== current.commit) publish(next);
  }

  async function tick() {
    if (inFlight || (persisted && current.commit === installedCommit)) return;
    inFlight = true;
    try {
      await loadPrevious();
      await recover();
      if (!persisted) {
        await save(current);
        persisted = true;
      }
    } catch (error) { onError(error); }
    finally { inFlight = false; }
  }

  return { tick, response: () => body, snapshot: () => current, isSynced: () => current.commit === installedCommit };
}
