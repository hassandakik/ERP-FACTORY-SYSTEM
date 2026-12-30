export declare const PHASE9_FACTORY_REQUEST_KIND: "factory.request.v1";
export declare const PHASE9_FACTORY_ROW_CHANGED_CONFLICT: "PHASE9_FACTORY_ROW_CHANGED";
export declare const PHASE9_FACTORY_REVIEW_CONFLICT: "PHASE9_FACTORY_REVIEW_REQUIRED";
export declare const PHASE9_FACTORY_REPLAY_APP_MISSING: "PHASE9_FACTORY_REPLAY_APP_MISSING";
export declare const PHASE9_FACTORY_REPLAY_FAILED: "PHASE9_FACTORY_REPLAY_FAILED";
export declare const PHASE9_FACTORY_REPLAY_HEADERS: readonly string[];

export type Phase9FactoryRowKey = Record<string, string | number | boolean | null>;

export type Phase9FactoryWrite = {
  table: string;
  op: "I" | "U" | "D";
  key: Phase9FactoryRowKey;
  /** The row before an update or delete (null for an insert). */
  before: Record<string, unknown> | null;
};

/** A body kept as bytes, sent before the entry. */
export type Phase9FactoryBodyFile = { contentType: string; sha256: string; size: number };

export type Phase9FactoryRequestEvidence = {
  requestId: string;
  companyId: number;
  factoryCompanyId: number | null;
  actorUserId: string;
  actorUsername: string;
  businessDate: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  /** The route's declared path, e.g. "/api/factory/pos/sales/:id". */
  route: string;
  path: string;
  /** The query string without "?". */
  query: string;
  headers: Record<string, string>;
  bodyJson: string;
  localRef: number;
  /** The PC's own ids (rows it created) the request names. */
  localRefs: number[];
  writes: Phase9FactoryWrite[];
  bodyFile?: Phase9FactoryBodyFile;
  /** The bale label numbers the PC gave out, in order. */
  baleNumbers?: Array<{ first: number; count: number }>;
};

export type Phase9FactoryRequestPayload = Phase9FactoryRequestEvidence & { kind: typeof PHASE9_FACTORY_REQUEST_KIND };

export declare class Phase9FactoryRequestRefusal extends Error {
  constructor(code: string);
}

export declare function phase9FactoryRequestEnvelope(
  evidence: Phase9FactoryRequestEvidence
): Phase9FactoryRequestPayload;
