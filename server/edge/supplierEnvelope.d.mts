export declare const PHASE9_SUPPLIER_CREATE_KIND: "supplier.create.v1";
export declare const PHASE9_SUPPLIER_UPDATE_KIND: "supplier.update.v1";
export declare const PHASE9_SUPPLIER_DUPLICATE_CONFLICT: "PHASE9_SUPPLIER_POSSIBLE_DUPLICATE";
export declare const PHASE9_SUPPLIER_EDIT_CLASH_CONFLICT: "PHASE9_SUPPLIER_EDIT_CLASH";

export type Phase9SupplierEditField = "legalName" | "email" | "phone" | "address" | "taxId" | "paymentTerms" | "active";
export type Phase9SupplierEditValue = string | boolean | null;

export declare const PHASE9_SUPPLIER_EDIT_FIELDS: Readonly<
  Record<Phase9SupplierEditField, (value: unknown) => boolean>
>;

export type Phase9SupplierFields = {
  legalName: string;
  code: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  taxId: string | null;
  paymentTerms: string | null;
  openingBalance: string;
  active: boolean;
};

export type Phase9SupplierCreateEvidence = {
  requestId: string;
  companyId: number;
  actorUserId: string;
  actorUsername: string;
  businessDate: string;
  localSupplierId: number;
  supplier: Phase9SupplierFields;
};

export type Phase9SupplierCreatePayload = Phase9SupplierCreateEvidence & { kind: typeof PHASE9_SUPPLIER_CREATE_KIND };

export type Phase9SupplierUpdateEvidence = {
  requestId: string;
  companyId: number;
  actorUserId: string;
  actorUsername: string;
  businessDate: string;
  supplierId: number;
  changes: Partial<
    Record<Phase9SupplierEditField, { before: Phase9SupplierEditValue; after: Phase9SupplierEditValue }>
  >;
};

export type Phase9SupplierUpdatePayload = Phase9SupplierUpdateEvidence & { kind: typeof PHASE9_SUPPLIER_UPDATE_KIND };

export declare class Phase9SupplierRefusal extends Error {
  constructor(code: string);
}

export declare function phase9SupplierCreateEnvelope(
  evidence: Phase9SupplierCreateEvidence
): Phase9SupplierCreatePayload;
export declare function phase9SupplierUpdateEnvelope(
  evidence: Phase9SupplierUpdateEvidence
): Phase9SupplierUpdatePayload;
