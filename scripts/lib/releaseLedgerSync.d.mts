import type { Release } from "./releaseNotes.mjs";
export type VerifiedReleaseSnapshot = { commit: string; history: Release[]; pending: string[] };
export type ReleaseRuntimeArtifact = { installedCommit: string; syncing: boolean; snapshot: VerifiedReleaseSnapshot };
export declare function compareVersions(a: string, b: string): number;
export declare function isVerifiedSnapshot(value: unknown): value is VerifiedReleaseSnapshot;
export declare function presentReleaseHistory(snapshot: VerifiedReleaseSnapshot, installedCommit: string): Array<Release & {
  buildCommit?: string; installedCommit?: string; syncing?: boolean;
}>;
export declare function advanceReleaseSnapshot(base: VerifiedReleaseSnapshot, installedCommit: string,
  get?: (url: string) => Promise<string>, limit?: number): Promise<VerifiedReleaseSnapshot | null>;
