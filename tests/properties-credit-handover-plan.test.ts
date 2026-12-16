import { describe, expect, it } from "vitest";
import {
  planPropertiesCreditHandover,
  type CreditEnrollment,
  type CreditBalance,
} from "../server/services/intercompany/properties-credit-handover/planPropertiesCreditHandover";
import { defined } from "@shared/defined";
const enrollments: CreditEnrollment[] = [
  {
    erpCompanyId: 1,
    propertiesCompanyId: 13,
    formerParentCompanyId: null,
    formerChildCreditAccountId: null,
    formerParentReceivableAccountId: null,
    newChildCreditAccountId: 4209,
    newParentReceivableAccountId: 4210,
  },
  {
    erpCompanyId: 7,
    propertiesCompanyId: 13,
    formerParentCompanyId: 1,
    formerChildCreditAccountId: 348,
    formerParentReceivableAccountId: 349,
    newChildCreditAccountId: 4211,
    newParentReceivableAccountId: 4212,
  },
  {
    erpCompanyId: 8,
    propertiesCompanyId: 13,
    formerParentCompanyId: 1,
    formerChildCreditAccountId: 357,
    formerParentReceivableAccountId: 345,
    newChildCreditAccountId: 4213,
    newParentReceivableAccountId: 4214,
  },
  {
    erpCompanyId: 9,
    propertiesCompanyId: 13,
    formerParentCompanyId: 1,
    formerChildCreditAccountId: 383,
    formerParentReceivableAccountId: 384,
    newChildCreditAccountId: 4215,
    newParentReceivableAccountId: 4216,
  },
  {
    erpCompanyId: 19,
    propertiesCompanyId: 13,
    formerParentCompanyId: 1,
    formerChildCreditAccountId: 3486,
    formerParentReceivableAccountId: 3487,
    newChildCreditAccountId: 4217,
    newParentReceivableAccountId: 4218,
  },
];
const fixtures = ["215291.91", "489554.82", "547048.65", "147025.58"];
const balances: CreditBalance[] = enrollments.flatMap((e, i) => [
  { companyId: e.erpCompanyId, accountId: e.newChildCreditAccountId, signedClosing: "0.00", unused: true },
  { companyId: 13, accountId: e.newParentReceivableAccountId, signedClosing: "0.00", unused: true },
  ...(i === 0
    ? []
    : [
        {
          companyId: e.erpCompanyId,
          accountId: defined(e.formerChildCreditAccountId, "e.formerChildCreditAccountId"),
          signedClosing: "-" + fixtures[i - 1],
          unused: false,
        },
        {
          companyId: 1,
          accountId: defined(e.formerParentReceivableAccountId, "e.formerParentReceivableAccou..."),
          signedClosing: fixtures[i - 1],
          unused: false,
        },
      ]),
]);
const plan = (b = balances) =>
  planPropertiesCreditHandover({ formerParentId: 1, propertiesId: 13, enrollments, balances: b });
describe("Properties credit handover preview", () => {
  it("reuses old child accounts and carries existing matched balances without changing any child history", () => {
    const result = plan();
    expect(result.held).toBe(false);
    expect(result.postingAuthorized).toBe(false);
    expect(result.signedTransferTotal).toBe("1398920.96");
    expect(result.rows.map((r) => r.effectiveChildAccountId)).toEqual([4209, 348, 357, 383, 3486]);
    expect(result.rows[0].journals).toEqual([]);
    expect(result.rows[1].journals).toEqual([
      {
        companyId: 1,
        entries: [
          { accountId: 349, accountRole: "former-parent-receivable", debit: "0.00", credit: "215291.91" },
          { accountId: null, accountRole: "handover-clearing", debit: "215291.91", credit: "0.00" },
        ],
      },
      {
        companyId: 13,
        entries: [
          { accountId: 4212, accountRole: "properties-successor", debit: "215291.91", credit: "0.00" },
          { accountId: null, accountRole: "handover-clearing", debit: "0.00", credit: "215291.91" },
        ],
      },
    ]);
    expect(result.rows.flatMap((r) => r.journals).every((j) => [1, 13].includes(j.companyId))).toBe(true);
  });
  it("holds non-reconciling balances and new accounts that already have activity", () => {
    const result = plan(
      balances.map((b) =>
        b.accountId === 348 ? { ...b, signedClosing: "-215291.90" } : b.accountId === 4214 ? { ...b, unused: false } : b
      )
    );
    expect(result.held).toBe(true);
    expect(result.rows[1].heldReasons).toContain("original-pair-does-not-reconcile");
    expect(result.rows[2].heldReasons).toContain("successor-account-not-unused");
    expect(result.rows[1].journals).toEqual([]);
    expect(result.rows[2].journals).toEqual([]);
  });
  it("does not infer missing balances or accept repeated account evidence", () => {
    expect(() => plan(balances.filter((b) => b.accountId !== 349))).toThrow(/Missing current account evidence/);
    expect(() => plan([...balances, balances[0]])).toThrow(/Repeated account balance/);
  });
});
