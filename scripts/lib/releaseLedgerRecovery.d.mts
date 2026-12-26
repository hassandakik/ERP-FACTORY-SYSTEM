import type { Release } from "./releaseNotes.mjs";
export declare function readVerifiedCheckpoint(root: string): {
  anchor: string; numberedHistoryBlob: string; pending: Record<string, string>; history: Release[];
} | null;
