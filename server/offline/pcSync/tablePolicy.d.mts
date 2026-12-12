export declare const PC_SYNC_POLICY_PATH: string;

export type PcSyncPolicy = {
  redact?: Record<string, string[]>;
  excluded?: Record<string, string>;
  excludedPrefixes?: Record<string, string>;
  [key: string]: unknown;
};

export declare function loadPcSyncPolicy(path?: string): PcSyncPolicy;

export declare const SECRET_COLUMN_PATTERN: RegExp;

export type PcSyncParentLink = { table: string; column: string };

export type PcSyncRule =
  | { mode: "excluded"; reason: string }
  | { mode: "self"; column: string; redact: string[] }
  | { mode: "members"; table: string; column: string; redact: string[] }
  | { mode: "company"; redact: string[] }
  | { mode: "shared"; reason: string; redact: string[] }
  | { mode: "derived"; companyColumns: string[]; parents: PcSyncParentLink[]; redact: string[] };

/** Table name -> its column names, as readPublicSchema returns it. */
export type PcSyncSchema = Map<string, Set<string>>;

export declare function resolvePcSyncPolicy(
  policy: PcSyncPolicy,
  schema: PcSyncSchema
): { rules: Map<string, PcSyncRule>; problems: string[] };

export declare function readPublicSchema(client: {
  query(sql: string): Promise<{ rows: Array<{ table_name: string; column_name: string }> }>;
}): Promise<PcSyncSchema>;
