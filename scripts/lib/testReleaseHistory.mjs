import { existsSync } from "node:fs";
import path from "node:path";
import { readVerifiedCheckpoint } from "./releaseLedgerRecovery.mjs";
import { readReleaseHistory } from "./releaseNotes.mjs";

/**
 * Release history for tests. Some CI jobs unpack a source tarball without
 * .git, so they then use the verified checkpoint, as the app build does.
 * A real checkout keeps the strict history, and never hides an error in it.
 */
export function readTestReleaseHistory(root) {
  if (existsSync(path.join(root, ".git"))) return readReleaseHistory(root);
  const checkpoint = readVerifiedCheckpoint(root);
  if (!checkpoint) throw new Error("The verified release checkpoint is missing.");
  return checkpoint.history;
}
