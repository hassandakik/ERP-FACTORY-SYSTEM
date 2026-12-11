import { describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";

import { db, pool } from "../server/db";
import * as schema from "../shared/schema";
import { DIGEST, createStatementHandoverFixture } from "./helpers/statementHandoverFixture";

/**
 * An authorized freight change on a protected legacy PO whose parent freight
 * creditor was handed over posts a reviewed paired adjustment; the original
 * PO voucher is never rewritten and a replay does not duplicate the charge.
 */
const P = "legacyfreight";
const { f, account, voucher, protect, balance, entriesOf, preview, execute } = createStatementHandoverFixture(
  P,
  "LFDEST"
);

describe("legacy PO freight adjustment after a statement handover", () => {
  it("posts an authorized freight edit on a protected legacy PO as a paired adjustment", async () => {
    const freight = await account(f.ctx.companyId, "FREIGHT", "Liability", "0", "Cr");
    const purchases = await account(f.ctx.companyId, "PURCH", "Expense");
    const childCredit = await account(f.ctx.companyId, "PCREDIT", "Liability", "0", "Cr");
    const receivable = await account(f.dest, "RECV", "Asset");
    await db.insert(schema.intercompanyAccountLinks).values({
      label: `${P} child credit`,
      sourceCompanyId: f.dest,
      sourceLedgerAccountId: receivable,
      destCompanyId: f.ctx.companyId,
      destLedgerAccountId: childCredit,
      active: true,
    });
    await db
      .insert(schema.companySettings)
      .values({ companyId: f.ctx.companyId, parentCreditAccountId: childCredit })
      .onConflictDoUpdate({ target: schema.companySettings.companyId, set: { parentCreditAccountId: childCredit } });
    const poVoucher = await voucher(f.ctx.companyId, "2026-05-02", [
      { accountId: purchases, debit: "1000.00" },
      { accountId: freight, credit: "150.00" },
      { accountId: f.ctx.cashAccountId, credit: "850.00" },
    ]);
    await protect(f.ctx.companyId, poVoucher);
    const [supplier] = await db
      .insert(schema.suppliers)
      .values({ companyId: f.ctx.companyId, code: `${P}-SUP-${freight}`, legalName: `${P} supplier`, email: `${P}@example.test` })
      .returning();
    await pool.query("UPDATE suppliers SET company_id = $1 WHERE id = $2", [f.ctx.companyId, supplier.id]);
    const [container] = await db
      .insert(schema.containers)
      .values({
        companyId: f.ctx.companyId,
        containerNumber: `${P}-C1`,
        supplierId: supplier.id,
        importDate: "2026-05-01",
      })
      .returning();
    const [po] = await db
      .insert(schema.purchaseOrders)
      .values({
        containerId: container.id,
        supplierId: supplier.id,
        companyId: f.ctx.companyId,
        poNumber: `${P}-PO1`,
        voucherId: poVoucher,
        itemsTotal: "850.00",
        freight: "150.00",
        freightPaidBy: "parent",
        freightParentAccountId: freight,
      })
      .returning();
    await db.insert(schema.propertiesCutoverPoHistory).values({
      poId: po.id,
      companyId: f.ctx.companyId,
      originalPoNumber: po.poNumber,
      originalPurchaseVoucherId: poVoucher,
      status: "held-no-current-parent-lookup",
      cutoverDigest: DIGEST,
    });

    // Ordinary PO edit refuses; handover the creditor first.
    const patch = await f.agent.patch(`/api/purchase-orders/${po.id}`).send({ freight: "175.00" });
    expect(patch.status, patch.text).toBe(409);
    const handover = await preview(freight);
    expect(handover.status, handover.text).toBe(200);
    expect((await execute(freight, handover.body.digest)).status).toBe(200);
    const successor = (
      await db
        .select()
        .from(schema.accountStatementHandovers)
        .where(eq(schema.accountStatementHandovers.originalAccountId, freight))
    )[0].successorAccountId;

    const body = { poCompanyId: f.ctx.companyId, propertiesCompanyId: f.dest, poId: po.id, freightAfter: "175.00" };
    const reviewed = await f.agent.post("/api/admin/account-migration/legacy-freight-adjustment/preview").send(body);
    expect(reviewed.status, reviewed.text).toBe(200);
    expect(reviewed.body).toMatchObject({
      freightBefore: "150.00",
      delta: "25.00",
      purchaseAccountId: purchases,
      childCreditAccountId: childCredit,
      receivableAccountId: receivable,
    });
    const adjust = {
      ...body,
      expectedDigest: reviewed.body.digest,
      reason: "Revised carrier invoice",
      documentEvidence: "Invoice FR-2026-77",
    };
    const posted = await f.agent.post("/api/admin/account-migration/legacy-freight-adjustment/execute").send(adjust);
    expect(posted.status, posted.text).toBe(200);
    expect(await balance(f.dest, "ledger", successor)).toBe("-175.00");
    expect(await balance(f.ctx.companyId, "ledger", freight)).toBe("0.00");
    expect((await entriesOf([poVoucher])).length).toBe(3);
    // Replaying the same reviewed request does not duplicate the charge.
    const replay = await f.agent.post("/api/admin/account-migration/legacy-freight-adjustment/execute").send(adjust);
    expect([400, 409]).toContain(replay.status);
    // The original PO voucher stays untouched; the successor carries the delta only.
    const [{ n }] = (
      await db.execute<{ n: number }>(
        sql`SELECT count(*)::int AS n FROM voucher_entries WHERE ledger_account_id = ${successor}`
      )
    ).rows;
    expect(n).toBe(2);
    const rows = await db
      .select()
      .from(schema.historicalPoFreightAdjustments)
      .where(and(eq(schema.historicalPoFreightAdjustments.poId, po.id)));
    expect(rows).toHaveLength(1);
  });
});
