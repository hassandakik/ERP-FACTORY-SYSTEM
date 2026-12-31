/**
 * An ERP company that still buys for its group: it is the parent of a second
 * ERP company with an original credit pair, owns one unreceived container and
 * has no trading setup with Properties yet. Everything the move of purchasing
 * to Properties starts from.
 */
import type { PoolClient } from "pg";
import { expect } from "vitest";
import { companyBusinessDate } from "../../server/services/accounting/companyBusinessDate";
import { seedHistoricalOtw, type HistoricalOtwMode } from "./historicalOtwRehearsal/context";
import { signInOwner } from "./committedHistoricalTrade";
import { rowInserter } from "./insertRow";
import { createIntercompanyTradeWorld } from "./intercompanyTradeFixture";

export async function purchasingGroupWorld(
  client: PoolClient,
  mode: Exclude<HistoricalOtwMode, "direct-git"> = "periodic-supplier"
) {
  const w = await createIntercompanyTradeWorld(client);
  const insert = rowInserter(w.one);
  await w.q("DELETE FROM intercompany_relationship_policies WHERE id=$1", [w.relationshipId]);
  await w.q("DELETE FROM suppliers WHERE id=$1", [w.partnerSupplierId]);
  const seed = await seedHistoricalOtw(w, mode);
  const child = await w.company("C", "erp");
  await w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [seed.erp, child]);
  await w.q(
    "INSERT INTO system_settings(key,value) VALUES('parentCompanyId',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    [String(seed.erp)]
  );
  const childCredit = await w.ledger(child, "PARENT-CREDIT", "Liability");
  const childBank = await w.ledger(child, "BANK", "Bank");
  const parentReceivable = await w.ledger(seed.erp, "CHILD-AR", "Asset");
  const parentBank = await w.ledger(seed.erp, "BANK", "Bank");
  await insert("company_settings", { company_id: child, parent_credit_account_id: childCredit });
  await insert("intercompany_account_links", {
    source_company_id: seed.erp,
    source_ledger_account_id: parentReceivable,
    dest_company_id: child,
    dest_ledger_account_id: childCredit,
    active: true,
  });
  // The parent lent the child 250 before the move.
  const loan = async (companyId: number, type: string, debit: number, credit: number) => {
    const voucher = await insert("vouchers", {
      company_id: companyId,
      voucher_number: `${w.tag}-LOAN-${companyId}`,
      voucher_type: type,
      voucher_date: "2026-06-01",
      total_amount: 250,
    });
    await insert("voucher_entries", {
      voucher_id: voucher,
      ledger_account_id: debit,
      debit_amount: 250,
      credit_amount: 0,
    });
    await insert("voucher_entries", {
      voucher_id: voucher,
      ledger_account_id: credit,
      debit_amount: 0,
      credit_amount: 250,
    });
  };
  await loan(seed.erp, "Payment", parentReceivable, parentBank);
  await loan(child, "Receipt", childBank, childCredit);
  await w.q("DELETE FROM user_company_roles WHERE user_id=$1", [w.userId]);
  await w.q("INSERT INTO user_company_roles(user_id,company_id,role) SELECT $1,id,'Developer' FROM companies", [
    w.userId,
  ]);
  // The original documents are history: settle their deferred checks before anything moves.
  await w.q("SET CONSTRAINTS ALL IMMEDIATE");
  await w.q("SET CONSTRAINTS ALL DEFERRED");
  const { agent, switchTo } = await signInOwner(w, seed.properties);
  return { w, seed, child, childCredit, parentReceivable, agent, switchTo };
}

export type PurchasingGroup = Awaited<ReturnType<typeof purchasingGroupWorld>>;
export const MOVE_EVIDENCE = "Checked against the original invoices";
export const MOVE_API = "/api/intercompany-container-trading";

/** The reviewer's answers for the whole group, taken from a fresh baseline. */
export async function reviewedMove(g: PurchasingGroup) {
  const asOf = await companyBusinessDate(g.seed.properties);
  const scope = { erpCompanyId: g.seed.erp, asOf };
  const captured = await g.agent.get(`${MOVE_API}/cutover-baseline`).query({ ...scope, compact: 1 });
  expect(captured.status, captured.text).toBe(200);
  const baselineDigest: string = captured.body.digest;
  const evidence = MOVE_EVIDENCE;
  const mappings = [{ sourceSupplierId: g.seed.external, action: "create", targetSupplierId: null, evidence }];
  const parent = {
    baselineDigest,
    childDecisions: [{ companyId: g.child, action: "reparent", evidence }],
    legacyCredits: [{ companyId: g.child, formerParentReceivableAccountId: g.parentReceivable, evidence }],
  };
  const otw = {
    baselineDigest,
    mappings,
    postingDate: asOf,
    reason: "Properties buys from now on",
    containerIds: [g.seed.containerId],
    fullGroup: true,
    confirmations: [{ containerId: g.seed.containerId, cost: "100.00", evidence }],
  };
  const post = (path: string, body: object) => g.agent.post(`${MOVE_API}/${path}`).send({ ...scope, ...body });
  const get = (path: string, query: object = {}) => g.agent.get(`${MOVE_API}/${path}`).query({ ...scope, ...query });
  return { asOf, scope, baselineDigest, summary: captured.body.data, mappings, parent, otw, post, get };
}

/** The approved body of the permanent move, from the complete review. */
export async function approvedMove(m: Awaited<ReturnType<typeof reviewedMove>>) {
  const review = await m.post("historical-otw-preview", {
    otw: m.otw,
    parent: m.parent,
    reviewEvidence: MOVE_EVIDENCE,
  });
  expect(review.status, review.text).toBe(200);
  const body = {
    parent: m.parent,
    otw: m.otw,
    expectedOriginalParentDigest: review.body.parentDigest,
    expectedOriginalOtwDigest: review.body.otwDigest,
    expectedProvisioningDigest: review.body.provisioningDigest,
    provisioningEvidence: MOVE_EVIDENCE,
    expectedContainerCount: 1,
    expectedLandedTotal: "100.00",
    confirmation: "TRANSFER OTW ON TEST DATABASE",
    backupReference: "backup-2026-06",
  };
  return { review: review.body, body };
}
