import bcrypt from "bcryptjs";
import supertest from "supertest";
import { rolledBackApp } from "./rolledBackFactoryApp";
import { readPropertiesCutoverOtw } from "../../server/services/accounting/erp-net-position-otw/readPropertiesCutoverOtw";
import { companyStockValue } from "../../server/services/inventory/stock-valuation/stockValuation";
import { holdLinkedReceiptTx } from "../../server/services/intercompany/holdLinkedReceiptTx";
import { adjustInventory } from "../../server/inventoryHelper";
import { loadLinkedPeriodicSuspensionPlanTx } from "../../server/services/intercompany/loadLinkedPeriodicSuspensionPlanTx";
import { expect, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { intercompanyAuditEvents, inventory } from "@shared/schema";
import { rehearseHistoricalLinkedReceiptTx } from "../../server/services/intercompany/receipt";
import { assertOriginalVoucherEvidence } from "../../server/services/intercompany/payment-core/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../../server/services/security/transactionCompanyScope";
import type { DbTransaction } from "../../server/db";
import type {
  HistoricalOtwContext,
  HistoricalOtwOperation,
  HistoricalOtwState,
  HistoricalPostedReceipt,
  HistoricalInventoryRow,
  HistoricalReceiptInput,
  HistoricalReceiver,
} from "./historicalOtwRehearsalSetup";

export async function rehearseHistoricalShortageHold(
  tx: DbTransaction,
  c: HistoricalOtwContext,
  state: HistoricalOtwState,
  operation: HistoricalOtwOperation,
  receiptInput: HistoricalReceiptInput,
  receiver: HistoricalReceiver
) {
  const { w, erp, properties, locationId, ids, baseline, trade } = c;
  const verifiedTrade = state.verifiedTrade;
  const expectedStockItemId = state.expectedStockItemId;
  await assertTransactionCompanyScope(tx, erp);
  await adjustInventory(tx, locationId, expectedStockItemId, -1, erp, 25, "disposable-shortage-plan");
  const [pre] = await tx
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, erp),
        eq(inventory.locationId, locationId),
        eq(inventory.stockItemId, expectedStockItemId)
      )
    );
  expect(pre).toMatchObject({ quantity: "-1.000", totalValue: "-25.00" });
  const posted = await rehearseHistoricalLinkedReceiptTx(
    tx,
    { ...receiptInput, allowStockVariance: true },
    receiver,
    verifiedTrade
  );
  await assertTransactionCompanyScope(tx, erp);
  const { plan } = await loadLinkedPeriodicSuspensionPlanTx(tx, {
    companyId: erp,
    receiptId: posted.receiptId,
  });
  expect(plan).toMatchObject([
    {
      stockItemId: expectedStockItemId,
      quantity: "1.000",
      grossValue: "120.00",
      inventoryValue: "25.00",
      settlementVariance: "95.00",
      shortageAdded: "1.000",
      after: { quantity: "-1.000", totalValue: "-25.00", costMemory: "25.0000000" },
    },
  ]);
  const charges = async () =>
    (
      await tx.execute<{ optional: boolean }>(sql`
            SELECT v.optional FROM public.vouchers v JOIN public.intercompany_receipt_local_charge_vouchers c
              ON c.voucher_id=v.id AND c.destination_company_id=v.company_id
            WHERE c.trade_id=${trade.tradeId} AND c.destination_company_id=${erp} ORDER BY c.position
          `)
    ).rows;
  expect(await charges()).toEqual([{ optional: false }, { optional: false }]);
  await w.q("SET CONSTRAINTS ALL IMMEDIATE");
  await w.q("SET CONSTRAINTS ALL DEFERRED");
  await w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [properties, erp]);
  await w.q(
    "INSERT INTO system_settings(key,value) VALUES('parentCompanyId',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    [String(properties)]
  );
  await w.q(
    "INSERT INTO company_settings(company_id,parent_credit_account_id) VALUES($1,$2) ON CONFLICT(company_id) DO UPDATE SET parent_credit_account_id=excluded.parent_credit_account_id",
    [erp, w.accounts.destinationPayableAccountId]
  );
  await tx.execute(sql`
            INSERT INTO public.properties_purchasing_enrollments
              (erp_company_id,properties_company_id,relationship_id,new_child_credit_account_id,
              new_parent_receivable_account_id,cutover_digest,effective_date)
            SELECT ${erp},${properties},id,destination_payable_account_id,source_receivable_account_id,
              ${baseline.digest},'2026-06-02'::date FROM public.intercompany_relationship_policies
            WHERE id=${w.relationshipId}
          `);
  expect((await readPropertiesCutoverOtw(erp, "2026-06-20", tx)).additionalUsd).toBe("0.00");
  const priorVersion = operation === "old-hold-stock" ? 2 : 1;
  if (operation === "old-hold-stock") {
    await rehearseHistoricalOldHoldStockHttp(tx, c, state, { posted, pre, charges });
    return;
  }
  const suspended = await holdLinkedReceiptTx(tx, {
    companyId: erp,
    receiptId: posted.receiptId,
    expectedVersion: priorVersion,
    action: "suspend",
    businessDate: "2026-06-21",
    actor: { userId: w.userId, reason: "Test exact suspension" },
  });
  expect(suspended).toMatchObject({ state: "suspended", version: priorVersion + 1, stockApplied: true });
  const takeStock = async () => (await tx.select().from(inventory).where(eq(inventory.id, pre.id)))[0];
  expect(await takeStock()).toMatchObject({ quantity: "-1.000", totalValue: "-25.00" });
  expect(await charges()).toEqual([{ optional: true }, { optional: true }]);
  expect((await readPropertiesCutoverOtw(erp, "2026-06-20", tx)).additionalUsd).toBe("0.00");
  expect((await readPropertiesCutoverOtw(erp, "2026-06-21", tx)).additionalUsd).toBe("100.00");
  expect(await companyStockValue(tx, erp, "2026-06-21")).toBe("0.00");
  await expect(
    holdLinkedReceiptTx(tx, {
      companyId: erp,
      receiptId: posted.receiptId,
      expectedVersion: priorVersion + 1,
      action: "suspend",
      businessDate: "2026-06-21",
      actor: { userId: w.userId, reason: "Duplicate stock suspension" },
    })
  ).rejects.toThrow();
  const restored = await holdLinkedReceiptTx(tx, {
    companyId: erp,
    receiptId: posted.receiptId,
    expectedVersion: priorVersion + 1,
    action: "restore",
    businessDate: "2026-06-22",
    actor: { userId: w.userId, reason: "Verify exact restore" },
  });
  expect(restored).toMatchObject({ state: "active", version: priorVersion + 2, stockApplied: true });
  expect(await takeStock()).toMatchObject({ quantity: "0.000", totalValue: "0.00" });
  expect(await charges()).toEqual([{ optional: false }, { optional: false }]);
  expect((await readPropertiesCutoverOtw(erp, "2026-06-21", tx)).additionalUsd).toBe("100.00");
  expect((await readPropertiesCutoverOtw(erp, "2026-06-22", tx)).additionalUsd).toBe("0.00");
  await assertOriginalVoucherEvidence(tx, baseline, ids);
}

export async function rehearseHistoricalOldHoldStockHttp(
  tx: DbTransaction,
  c: HistoricalOtwContext,
  state: HistoricalOtwState,
  held: { posted: HistoricalPostedReceipt; pre: HistoricalInventoryRow; charges: () => Promise<unknown> }
) {
  const { w, erp, properties, containerId, poId, trade } = c;
  const verifiedTrade = state.verifiedTrade;
  const expectedStockItemId = state.expectedStockItemId;
  const { posted, pre, charges } = held;
  // Simulate the event left by the older status-only action, without
  // fabricating stock movement evidence or changing the real receipt.
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: `ic-linked-receipt-lifecycle:${posted.receiptId}:2`,
    relationshipId: w.relationshipId,
    sourceCompanyId: properties,
    actorUserId: w.userId,
    eventType: "intercompany-linked-receipt-lifecycle",
    sourceReference: String(containerId),
    payload: {
      mode: "hold",
      state: "suspended",
      version: 2,
      action: "suspend",
      destinationCompanyId: erp,
      receiptId: posted.receiptId,
      tradeId: trade.tradeId,
      stock: [],
      journals: [],
      originalPostingDate: "2026-06-20",
      heldPostingDate: "2026-06-20",
      postingDate: null,
      optionalVoucherIds: [],
    },
  });
  const [{ dbName }] = await w.q<{ dbName: string }>('SELECT current_database() AS "dbName"');
  vi.stubEnv("PROPERTIES_TEST_CUTOVER_ENABLE", "COMMIT_ISOLATED_TEST_ONLY");
  vi.stubEnv("PROPERTIES_TEST_CUTOVER_DATABASE", dbName);
  vi.stubEnv("PROPERTIES_TEST_CUTOVER_SOURCE_DATABASE", "unconnected_production_placeholder");
  vi.stubEnv("PROPERTIES_PRODUCTION_OTW_ENABLE", undefined);
  try {
    await tx.insert(intercompanyAuditEvents).values({
      eventKey: w.tag + "-test-commit",
      relationshipId: w.relationshipId,
      sourceCompanyId: properties,
      actorUserId: w.userId,
      sourceReference: w.tag,
      eventType: "properties-isolated-test-cutover-committed",
      payload: {
        committed: true,
        database: dbName,
        productionActivationAuthorized: false,
        otwSummary: {
          containers: [
            {
              tradeId: trade.tradeId,
              containerId,
              destinationPoId: poId,
              sourcePoId: verifiedTrade.originalSupplierPoId,
              manifestDigest: trade.manifestDigest,
            },
          ],
        },
      },
    });
    const password = "sandbox-linked-receipt-password";
    await w.q("UPDATE users SET password=$1 WHERE id=$2", [await bcrypt.hash(password, 4), w.userId]);
    const [{ username }] = await w.q<{ username: string }>("SELECT username FROM users WHERE id=$1", [w.userId]);
    const agent = supertest.agent(await rolledBackApp());
    const login = await agent
      .post("/api/auth/login")
      .set("X-Forwarded-For", "10.77.29.55")
      .send({ username, password });
    expect(login.status, login.text).toBe(200);
    const selected = await agent.post("/api/auth/set-company").send({ companyId: erp });
    expect(selected.status, selected.text).toBe(200);
    const route = `/api/offloads/-${posted.receiptId}/toggle-optional`;
    const operation = {
      clientRequestId: w.tag + "-suspend-http",
      linkedReceipt: {
        action: "suspend",
        expectedVersion: 2,
        expectedPostingDate: "2026-06-20",
        reason: "Complete previous stock hold",
      },
    };
    const held = await agent.post(route).send(operation);
    expect(held.status, held.text).toBe(200);
    expect(held.body).toMatchObject({
      state: "suspended",
      version: 3,
      stockApplied: true,
      replayed: false,
    });
    const again = await agent.post(route).send(operation);
    expect(again.status, again.text).toBe(200);
    expect(again.body).toMatchObject({ replayed: true });
    await assertTransactionCompanyScope(tx, erp);
    const [afterHold] = await tx.select().from(inventory).where(eq(inventory.id, pre.id));
    expect(afterHold).toMatchObject({ quantity: "-1.000", totalValue: "-25.00" });
    expect(await charges()).toEqual([{ optional: true }, { optional: true }]);
    const back = await agent.post(route).send({
      clientRequestId: w.tag + "-restore-http",
      linkedReceipt: { ...operation.linkedReceipt, action: "restore", expectedVersion: 3 },
    });
    expect(back.status, back.text).toBe(200);
    expect(back.body).toMatchObject({ state: "active", version: 4, stockApplied: true });
    await assertTransactionCompanyScope(tx, erp);
    const snapshot = async () => ({
      inventory: (await tx.select().from(inventory).where(eq(inventory.id, pre.id)))[0],
      moves: await w.q("SELECT * FROM canonical_stock_movements WHERE company_id=$1 AND stock_item_id=$2 ORDER BY id", [
        erp,
        expectedStockItemId,
      ]),
      ledger: await w.q(
        "SELECT ve.* FROM voucher_entries ve JOIN intercompany_receipt_local_charge_vouchers c ON c.voucher_id=ve.voucher_id WHERE c.trade_id=$1 ORDER BY ve.id",
        [trade.tradeId]
      ),
    });
    const before = await snapshot();
    const change = {
      clientRequestId: w.tag + "-redate-http",
      linkedReceipt: {
        action: "correct-date",
        expectedVersion: 4,
        expectedPostingDate: "2026-06-20",
        postingDate: "2026-06-21",
        reason: "Correct the offload and linked charge dates",
      },
    };
    const dated = await agent.post(route).send(change);
    expect(dated.status, dated.text).toBe(200);
    expect(dated.body).toMatchObject({
      state: "active",
      version: 5,
      postingDate: "2026-06-21",
      replayed: false,
    });
    expect((await agent.post(route).send(change)).body).toMatchObject({ version: 5, replayed: true });
    await assertTransactionCompanyScope(tx, erp);
    const updated = await w.q<{ date: string; effective: string; optional: boolean }>(
      "SELECT v.voucher_date::date::text AS date,v.effective_date::date::text AS effective,v.optional FROM vouchers v JOIN intercompany_receipt_local_charge_vouchers c ON c.voucher_id=v.id WHERE c.trade_id=$1 ORDER BY c.position",
      [trade.tradeId]
    );
    expect(updated).toEqual(Array(2).fill({ date: "2026-06-21", effective: "2026-06-21", optional: false }));
    expect(await snapshot()).toEqual(before);
    const readback = await agent.get(`/api/offloads/-${posted.receiptId}`);
    expect(readback.status, readback.text).toBe(200);
    expect(readback.body).toMatchObject({ offloadedAt: "2026-06-21", linkedReceiptLifecycleVersion: 5 });
    const voucherIds = dated.body.voucherIds as number[];
    expect(voucherIds).toHaveLength(2);
    const dayRows = async (day: string) => {
      const response = await agent.get("/api/daybook").query({ startDate: day, endDate: day, page: 1, limit: 100 });
      expect(response.status, response.text).toBe(200);
      return response.body.items.filter(
        (row: { _type: string; data: { id: number } }) =>
          (row._type === "offload" && row.data.id === -posted.receiptId) ||
          (row._type === "voucher" && voucherIds.includes(row.data.id))
      );
    };
    expect(await dayRows("2026-06-20")).toHaveLength(0);
    expect(await dayRows("2026-06-21")).toHaveLength(3);
    const stale = await agent.post(route).send({
      ...change,
      clientRequestId: w.tag + "-stale-date",
      linkedReceipt: { ...change.linkedReceipt, postingDate: "2026-06-22" },
    });
    expect(stale.status, stale.text).toBe(409);
    await assertTransactionCompanyScope(tx, erp);
    expect(
      (
        await w.q("SELECT posting_date::text AS day FROM intercompany_destination_receipts WHERE id=$1", [
          posted.receiptId,
        ])
      )[0]
    ).toEqual({ day: "2026-06-20" });
    expect(await snapshot()).toEqual(before);
    await expect(
      tx.transaction(async (savepoint) => {
        await savepoint.execute(sql`UPDATE public.vouchers SET voucher_date='2026-06-22'
                  WHERE id=${voucherIds[0]} AND company_id=${erp}`);
      })
    ).rejects.toThrow();
    const suspendAgain = await agent.post(route).send({
      clientRequestId: w.tag + "-suspend-stays-redated",
      linkedReceipt: {
        action: "suspend",
        expectedVersion: 5,
        expectedPostingDate: "2026-06-21",
        reason: "Verify suspension after date correction",
      },
    });
    expect(suspendAgain.status, suspendAgain.text).toBe(200);
    expect(suspendAgain.body).toMatchObject({ heldPostingDate: "2026-06-21", version: 6 });
    expect((await agent.get(`/api/offloads/-${posted.receiptId}`)).body).toMatchObject({
      offloadedAt: "2026-06-21",
      optional: true,
    });
    const restoreAgain = await agent.post(route).send({
      clientRequestId: w.tag + "-restore-stays-redated",
      linkedReceipt: {
        action: "restore",
        expectedVersion: 6,
        expectedPostingDate: "2026-06-21",
        reason: "Verify restore retains corrected date",
      },
    });
    expect(restoreAgain.status, restoreAgain.text).toBe(200);
    expect(restoreAgain.body).toMatchObject({ postingDate: "2026-06-21", version: 7 });
    return;
  } finally {
    vi.unstubAllEnvs();
  }
}
