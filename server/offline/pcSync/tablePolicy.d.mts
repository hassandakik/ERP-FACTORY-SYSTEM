export declare const PC_SYNC_POLICY_PATH: string;

export type PcSyncPolicy = {
  redact?: Record<string, string[]>;
  excluded?: Record<string, string>;
  excludedPrefixes?: Record<string, string>;
  [key: string]: unknown;
};

export declare function loadPcSyncPolicy(path?: string): PcSyncPolicy;
