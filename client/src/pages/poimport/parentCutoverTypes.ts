// The former-parent review of the Properties cutover: what is decided and what the server plans.

export type CutoverCompany = {
  id: number;
  name: string;
  companyType: string;
  active: boolean;
  baseCurrency: string | null;
  parentCompanyId: number | null;
};
export type CutoverLedger = {
  id: number;
  companyId: number;
  name: string;
  accountType: string;
  active: boolean;
  deletedAt: unknown;
  openingBalance: string | null;
};
export type ChildDecision = {
  action: "keep" | "reparent" | "";
  evidence: string;
  receivableId: string;
  creditEvidence: string;
};
export type ParentCutoverPlan = {
  digest: string;
  data: {
    baselineDigest: string;
    productionActivationAuthorized: false;
    financialPostingAuthorized: false;
    heldReasons: string[];
    outstandingOtwContainerIds: number[];
    topology: { globalParentBefore: string; globalParentAfter: string; enrolledCompanyIds: number[] };
    pairRows: Array<{
      companyId: number;
      companyName: string;
      oldCreditAccountId: number | null;
      oldParentReceivableAccountId: number | null;
      oldCreditBalance: string | null;
      oldParentReceivableBalance: string | null;
      relationshipId: number | null;
      newCreditPair: { childCode: string; parentCode: string; openingBalance: string };
      heldReasons: string[];
    }>;
    historicalPos: Array<{ status: string }>;
    tradingSetup: {
      digest: string;
      data: {
        counts: { ledgers: number; suppliers: number; relationships: number };
        heldReasons: string[];
        ledgers: Array<{ companyId: number; code: string; name: string; accountType: string; openingBalance: string }>;
        pairs: Array<{ companyId: number; partner: { code: string; name: string } }>;
      };
    };
  };
};
