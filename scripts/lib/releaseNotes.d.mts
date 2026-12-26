export type Release = { version: string; date: string; changes: string[] };
export type ReleaseBump = "patch" | "minor" | "major";
export type ReleaseNote = { file: string; bump: ReleaseBump; created: string; changes: string[] };

export declare const HISTORY_FILE: string;
export declare const NOTES_DIR: string;
export declare const BUMPS: ReleaseBump[];
export declare function nextVersion(version: string, bump: ReleaseBump): string;
export declare function parseNote(file: string, text: string): ReleaseNote;
export declare function readNotes(root: string): ReleaseNote[];
export declare function numberNotes(history: Release[], notes: ReleaseNote[]): Release[];
export declare function readReleaseHistory(root: string, ref?: string, options?: { buildMode?: boolean }): Release[];
