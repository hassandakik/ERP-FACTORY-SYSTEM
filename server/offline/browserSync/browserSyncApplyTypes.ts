// Extracted from ./browserSyncApply.ts
import type { PoolClient } from "pg";

export interface BrowserOperationRequest {
  deviceId: string;
  operationId: string;
  kind: string;
  localRef: number;
  capturedAt: string;
  input?: unknown;
  /**
   * A finished envelope built by a PC's live route in the change's own
   * transaction (edits and deletes of records it already had). Accepted only
   * when the caller allows it (the PC route), for PC_ENVELOPE_KINDS.
   */
  envelope?: Record<string, unknown>;
  /** A conflict code the user (Admin/Developer) approves, the factory's version winning. */
  override?: string | null;
  /** PC route only (see pcRequestExtras): the PC's record key, and a held customer's merge target. */
  pcKey?: string;
  mergeInto?: number;
}

export interface BrowserReceipt {
  operationId: string;
  kind: string;
  outcome: "cloud-applied" | "already-present" | "rejected-conflict";
  cloudRef: number | null;
  businessDate: string | null;
  replayed: boolean;
}

export type BrowserApplyResult =
  | { status: "applied"; receipt: BrowserReceipt }
  | { status: "conflict"; code: string; overridable: boolean; detail: Record<string, unknown> }
  | { status: "waiting"; code: string }
  | { status: "invalid"; code: string };

export class BrowserSyncRefusal extends Error {
  constructor(
    code: string,
    readonly status: number
  ) {
    super(code);
    this.name = "BrowserSyncRefusal";
  }
}

export interface PreparedOperation {
  stream: string;
  event: {
    sequence: string;
    operationId: string;
    companyId: number;
    actorUserId: string;
    kind: string;
    localRef: number;
    payload: Record<string, unknown>;
    payloadSha256: string;
  };
}

/** Server-side options; never taken from the request. */
export interface BrowserApplyOptions {
  /**
   * Conflict codes this caller may approve without an Admin/Developer (full
   * offline mode: owner-approved negative stock from PCs, always flagged).
   */
  preApprovedOverrides?: readonly string[];
  /** Accept a finished envelope (PC_ENVELOPE_KINDS); only the PC route sets this. */
  allowEnvelope?: boolean;
  /** Restrict new browser pilot postings to this business date and the live assigned till. */
  posCashBusinessDate?: string;
  /** Runs inside the apply transaction, after the receipt is written. */
  afterApply?: (client: PoolClient, receipt: BrowserReceipt, override: string | null) => Promise<void>;
}
