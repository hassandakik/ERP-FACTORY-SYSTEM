export declare const PHASE9_CUSTOMER_UPDATE_KIND: "customer.update.v1";
export declare const PHASE9_CUSTOMER_EDIT_CLASH_CONFLICT: "PHASE9_CUSTOMER_EDIT_CLASH";

export type Phase9CustomerEditField = "legalName" | "phone" | "active" | "statementNote" | "paymentTermsDays";
export type Phase9CustomerEditValue = string | number | boolean | null;

export declare const PHASE9_CUSTOMER_EDIT_FIELDS: Readonly<
  Record<Phase9CustomerEditField, (value: unknown) => boolean>
>;

export type Phase9CustomerUpdateEvidence = {
  requestId: string;
  companyId: number;
  actorUserId: string;
  actorUsername: string;
  businessDate: string;
  customerId: number;
  changes: Partial<
    Record<Phase9CustomerEditField, { before: Phase9CustomerEditValue; after: Phase9CustomerEditValue }>
  >;
};

export type Phase9CustomerUpdatePayload = Phase9CustomerUpdateEvidence & {
  kind: typeof PHASE9_CUSTOMER_UPDATE_KIND;
};

export declare class Phase9CustomerUpdateRefusal extends Error {
  constructor(code: string);
}

export declare function phase9CustomerUpdateEnvelope(
  evidence: Phase9CustomerUpdateEvidence
): Phase9CustomerUpdatePayload;

export declare function isPhase9PcCustomerId(id: unknown): boolean;
