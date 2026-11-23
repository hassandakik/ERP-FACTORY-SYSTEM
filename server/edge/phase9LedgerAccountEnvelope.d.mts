export declare const PHASE9_LEDGER_ACCOUNT_CREATE_KIND: "ledger_account.create.v1";
export declare const PHASE9_LEDGER_ACCOUNT_REVIEW_CONFLICT: "PHASE9_LEDGER_ACCOUNT_REVIEW";

export type Phase9LedgerAccountFields = {
  name: string;
  code: string;
  accountType: string;
  subType: string | null;
  parentId: number | null;
  openingBalance: string;
  openingBalanceSide: "Dr" | "Cr" | null;
};

export type Phase9LedgerAccountCreateEvidence = {
  requestId: string;
  companyId: number;
  actorUserId: string;
  actorUsername: string;
  businessDate: string;
  localLedgerAccountId: number;
  account: Phase9LedgerAccountFields;
};

export type Phase9LedgerAccountCreatePayload = Phase9LedgerAccountCreateEvidence & {
  kind: typeof PHASE9_LEDGER_ACCOUNT_CREATE_KIND;
};

export declare class Phase9LedgerAccountRefusal extends Error {
  constructor(code: string);
}

export declare function phase9LedgerAccountCreateEnvelope(
  evidence: Phase9LedgerAccountCreateEvidence
): Phase9LedgerAccountCreatePayload;

export declare const PHASE9_LEDGER_ACCOUNT_UPDATE_KIND: "ledger_account.update.v1";
export declare const PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW_CONFLICT: "PHASE9_LEDGER_ACCOUNT_EDIT_REVIEW";

export type Phase9LedgerAccountEditable = Phase9LedgerAccountFields & { active: boolean };
export type Phase9LedgerAccountChanges = {
  [K in keyof Phase9LedgerAccountEditable]?: {
    before: Phase9LedgerAccountEditable[K];
    after: Phase9LedgerAccountEditable[K];
  };
};

export type Phase9LedgerAccountUpdateEvidence = {
  requestId: string;
  companyId: number;
  actorUserId: string;
  actorUsername: string;
  businessDate: string;
  ledgerAccountId: number;
  changes: Phase9LedgerAccountChanges;
};

export type Phase9LedgerAccountUpdatePayload = Phase9LedgerAccountUpdateEvidence & {
  kind: typeof PHASE9_LEDGER_ACCOUNT_UPDATE_KIND;
};

export declare const PHASE9_LEDGER_ACCOUNT_EDIT_FIELDS: Readonly<
  Record<keyof Phase9LedgerAccountEditable, (value: unknown) => boolean>
>;

export declare function phase9LedgerAccountUpdateEnvelope(
  evidence: Phase9LedgerAccountUpdateEvidence
): Phase9LedgerAccountUpdatePayload;
