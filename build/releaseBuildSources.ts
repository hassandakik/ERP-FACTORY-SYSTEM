import { readdirSync } from "node:fs";
import path from "node:path";
import { readReleaseHistory } from "../scripts/lib/releaseNotes.mjs";
import { readVerifiedCheckpoint } from "../scripts/lib/releaseLedgerRecovery.mjs";

/** Only the build defers unavailable history. CLI/fold validation stays strict. */
export function releaseBuildSources(root: string) {
  return {
    readHistory: () => readReleaseHistory(root, undefined, { buildMode: true }),
    readPending: () => readdirSync(path.join(root, "release-notes"))
      .filter((file) => file.endsWith(".json")).map((file) => `release-notes/${file}`),
    readFallback: () => {
      const checkpoint = readVerifiedCheckpoint(root);
      if (!checkpoint) throw new Error("The verified release checkpoint is missing.");
      return { commit: checkpoint.anchor, history: checkpoint.history, pending: Object.keys(checkpoint.pending) };
    },
  };
}
