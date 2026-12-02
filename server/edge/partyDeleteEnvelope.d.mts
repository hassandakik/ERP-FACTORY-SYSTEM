export declare const PHASE9_CUSTOMER_DELETE_KIND: "customer.delete.v1";
export declare const PHASE9_SUPPLIER_DELETE_KIND: "supplier.delete.v1";
export declare const PHASE9_CUSTOMER_DELETE_CHANGED_CONFLICT: "PHASE9_CUSTOMER_DELETE_CHANGED";
export declare const PHASE9_SUPPLIER_DELETE_CHANGED_CONFLICT: "PHASE9_SUPPLIER_DELETE_CHANGED";

type Actor = { requestId: string; companyId: number; actorUserId: string; actorUsername: string; beforeSha256: string };
export type Phase9CustomerDeleteEvidence = Actor & { customerId: number };
export type Phase9SupplierDeleteEvidence = Actor & { supplierId: number };
export type Phase9CustomerDeletePayload = Phase9CustomerDeleteEvidence & { kind: typeof PHASE9_CUSTOMER_DELETE_KIND };
export type Phase9SupplierDeletePayload = Phase9SupplierDeleteEvidence & { kind: typeof PHASE9_SUPPLIER_DELETE_KIND };

export declare class Phase9PartyDeleteRefusal extends Error {
  constructor(code: string);
}

export declare function phase9CustomerDeleteEnvelope(
  evidence: Phase9CustomerDeleteEvidence
): Phase9CustomerDeletePayload;
export declare function phase9SupplierDeleteEnvelope(
  evidence: Phase9SupplierDeleteEvidence
): Phase9SupplierDeletePayload;
