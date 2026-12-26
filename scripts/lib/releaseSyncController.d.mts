import type { ReleaseRuntimeArtifact, VerifiedReleaseSnapshot } from "./releaseLedgerSync.mjs";
export declare function createReleaseSyncController(artifact: ReleaseRuntimeArtifact, dependencies: {
  load: () => Promise<VerifiedReleaseSnapshot | null>;
  save: (snapshot: VerifiedReleaseSnapshot) => Promise<void>;
  advance?: (snapshot: VerifiedReleaseSnapshot, installedCommit: string) => Promise<VerifiedReleaseSnapshot | null>;
  onError?: (error: unknown) => void;
}): {
  tick: () => Promise<void>;
  response: () => string;
  snapshot: () => VerifiedReleaseSnapshot;
  isSynced: () => boolean;
};
