import { createHash, randomBytes } from "node:crypto";
import ExcelJS from "exceljs";
import { and, eq, inArray } from "drizzle-orm";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "../server/db";
import { createHmdPurchaseImportServices } from "../server/services/hmdConnector/purchaseImportBindings";
import {
  auditLog,
  companies,
  containers,
  glInventoryCutovers,
  importLogs,
  ledgerAccounts,
  poLineItems,
  purchaseOrders,
  roleFeaturePermissions,
  stockItems,
  userCompanyRoles,
  users,
  voucherEntries,
  vouchers,
} from "../shared/schema";
import { companyScopedSuppliers } from "../shared/schema/supplierCompanyScope";
import { createPhase6Purchasing, ERP_COMMIT } from "hmd-system-connector/purchasing";
import { createIsolatedFileVault } from "hmd-system-connector/mcp/isolated-files";
import { buildMcpRegistry } from "hmd-system-connector/mcp/registry";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import type { Intent, Json } from "hmd-system-connector/security";
import { createOperationService } from "hmd-system-connector/security/operations";
import { createPostgresSecurityStore } from "hmd-system-connector/security/postgres";

const suffix = randomBytes(6).toString("hex");
const actorId = `hmd-purchase-actor-${suffix}`;
const approverId = `hmd-purchase-approver-${suffix}`;
let companyId = 0;
let otherCompanyId = 0;
let supplierId = 0;
let otherSupplierId = 0;
let itemId = 0;
let isolated: Pool;

const actor = Object.freeze({
  employeeId: actorId,
  authEpoch: "purchase-auth-1",
  enrollmentEpoch: "purchase-enrollment-1",
  clientId: "hmd-purchase-client",
  familyId: "hmd-purchase-family",
  resource: "https://hmd-test.invalid/mcp",
});
const approver = Object.freeze({ ...actor, employeeId: approverId, authEpoch: "purchase-approver-auth-1" });
const day = "2026-09-14";

async function workbook(containerNumber: string, poNumber: string, marker = "a"): Promise<Uint8Array> {
  const book = new ExcelJS.Workbook();
  book.creator = `HMD synthetic ${marker}`;
  const sheet = book.addWorksheet("Purchase");
  sheet.addRow([
    "PO_Number",
    "Container_Number",
    "Supplier_Code",
    "Item_Barcode",
    "Item_Name",
    "Quantity",
    "Rate",
    "Currency",
    "Freight",
  ]);
  sheet.addRow([
    poNumber,
    containerNumber,
    `SUP-${suffix}`,
    `ITEM-${suffix}`,
    "Synthetic purchase item",
    "2.000",
    "5.00",
    marker === "kwacha" ? "ZMW" : "USD",
    marker === "kwacha" ? "25.00" : "1.00",
  ]);
  if (marker === "extensions") {
    sheet.addRow([poNumber, containerNumber, `SUP-${suffix}`, `B-${suffix}`, "Second", "-1.000", "2.00", "USD", ""]);
    sheet.addRow([
      poNumber,
      containerNumber,
      `SUP-${suffix}`,
      `NEW-${suffix}`,
      "New article",
      "3.000",
      "3.00",
      "USD",
      "",
    ]);
    sheet.addRow([
      poNumber,
      containerNumber,
      `SUP-${suffix}`,
      `ALT-${suffix}`,
      "Old label",
      "1.000",
      "2.00",
      "USD",
      "",
    ]);
  }
  if (marker === "multi")
    sheet.addRow([
      poNumber + "-B",
      containerNumber,
      `SUP-${suffix}`,
      `B-${suffix}`,
      "Second",
      "1.000",
      "20.00",
      "USD",
      "0.00",
    ]);
  return new Uint8Array(await book.xlsx.writeBuffer());
}

beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
  if (process.env.NODE_ENV !== "test" || !["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error("HMD purchase-import tests require an isolated localhost database");
  }
  isolated = new Pool({ connectionString: url.toString(), max: 12 });
  await isolated.query("TRUNCATE hmd_connector_security_records,hmd_connector_security_audit RESTART IDENTITY");
  const createdCompanies = await db
    .insert(companies)
    .values([
      {
        code: `hmd-purchase-${suffix}`,
        name: `HMD purchase synthetic ${suffix}`,
        baseCurrency: "USD",
        companyType: "erp",
      },
      {
        code: `hmd-purchase-other-${suffix}`,
        name: `HMD purchase other ${suffix}`,
        baseCurrency: "USD",
        companyType: "erp",
      },
    ])
    .returning();
  companyId = createdCompanies[0].id;
  otherCompanyId = createdCompanies[1].id;
  const [supplier] = await db
    .insert(companyScopedSuppliers)
    .values({
      companyId,
      code: `SUP-${suffix}`,
      legalName: "Synthetic supplier",
      email: `supplier-${suffix}@invalid.test`,
      active: true,
    })
    .returning();
  supplierId = supplier.id;
  const [otherSupplier] = await db
    .insert(companyScopedSuppliers)
    .values({
      companyId: otherCompanyId,
      code: `SUP-OTHER-${suffix}`,
      legalName: "Synthetic other supplier",
      email: `supplier-other-${suffix}@invalid.test`,
      active: true,
    })
    .returning();
  otherSupplierId = otherSupplier.id;
  const [item] = await db
    .insert(stockItems)
    .values({ companyId, code: `ITEM-${suffix}`, name: "Synthetic purchase item", uom: "EA", active: true })
    .returning();
  itemId = item.id;
  await db.insert(ledgerAccounts).values([
    {
      companyId,
      code: "PURCHASES",
      name: "Purchases",
      accountType: "Expense",
      subType: "Direct Expense",
      openingBalanceSide: "Dr",
    },
    {
      companyId,
      code: "GOODS_IN_TRANSIT",
      name: "Goods in Transit",
      accountType: "Asset",
      subType: "Current Asset",
      openingBalanceSide: "Dr",
    },
  ]);
  await db.insert(glInventoryCutovers).values({
    companyId,
    effectiveFrom: "2000-01-01",
    status: "ACTIVE",
    openingPlan: { qualification: true },
    appliedBy: actorId,
  });
  await db.insert(users).values([
    { id: actorId, username: actorId, password: "synthetic-not-a-login", active: true },
    { id: approverId, username: approverId, password: "synthetic-not-a-login", active: true },
  ]);
  await db.insert(userCompanyRoles).values([
    { userId: actorId, companyId, role: "Manager" },
    { userId: approverId, companyId, role: "Admin" },
  ]);
  await db.insert(roleFeaturePermissions).values([
    { companyId, role: "Manager", featureKey: "mod_inventory", enabled: true },
    { companyId, role: "Manager", featureKey: "act_import_data", enabled: true },
  ]);
});

afterAll(async () => {
  if (!isolated) return;
  await isolated.query("DROP TRIGGER IF EXISTS hmd_force_purchase_audit_failure ON audit_log");
  await isolated.query("DROP FUNCTION IF EXISTS hmd_force_purchase_audit_failure() CASCADE");
  await isolated.end();
});

describe("HMD public canonical XLSX purchase import on PostgreSQL", () => {
  it("rejects formula-bearing and multi-sheet workbooks before ERP planning", async () => {
    const services = createHmdPurchaseImportServices({ erpCommit: ERP_COMMIT });
    const formulaBook = new ExcelJS.Workbook();
    const formulaSheet = formulaBook.addWorksheet("Purchase");
    formulaSheet.getCell("A1").value = { formula: "1+1", result: 2 };
    await expect(
      services.decodeXlsx({}, new Uint8Array(await formulaBook.xlsx.writeBuffer()), {
        maxRows: 201,
        maxColumns: 16,
        maxCellChars: 4096,
        maxFileBytes: 2_097_152,
        maxExpandedBytes: 8_388_608,
        maxZipEntries: 512,
      })
    ).rejects.toThrow(/formula/i);
    const multiBook = new ExcelJS.Workbook();
    multiBook.addWorksheet("Purchase").addRow(["PO_Number"]);
    multiBook.addWorksheet("Hidden", { state: "hidden" }).addRow(["unexpected"]);
    await expect(
      services.decodeXlsx({}, new Uint8Array(await multiBook.xlsx.writeBuffer()), {
        maxRows: 201,
        maxColumns: 16,
        maxCellChars: 4096,
        maxFileBytes: 2_097_152,
        maxExpandedBytes: 8_388_608,
        maxZipEntries: 512,
      })
    ).rejects.toThrow(/one visible worksheet/i);
  });

  it("posts one exact ordinary USD purchase atomically with permission, approval, replay, concurrency and rollback controls", async () => {
    const crypto = createNodeSecurityCrypto();
    const vault = createIsolatedFileVault({
      clock: { now: () => Date.now() },
      crypto,
      authorize: async (current: { employeeId: string }, scopedCompanyId: number) =>
        current.employeeId === actorId && scopedCompanyId === companyId,
      digestBytes: (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("base64url"),
    });
    const services = createHmdPurchaseImportServices({ erpCommit: ERP_COMMIT });
    const layer = createPhase6Purchasing({
      environment: "isolated",
      productionEnabled: false,
      erpCommit: ERP_COMMIT,
      reviewId: `erp-purchase-import-${ERP_COMMIT.slice(0, 12)}`,
      vault,
      clock: { now: () => Date.now() },
      crypto,
      services,
    });
    const registry = buildMcpRegistry(layer.tools, "0.23.0");
    const store = createPostgresSecurityStore(isolated);
    const operationMap = new Map(registry.operations.map((operation: { id: string }) => [operation.id, operation]));
    const service = createOperationService({
      clock: { now: () => Date.now() },
      crypto,
      registry: operationMap,
      policy: {
        allowOperation: async (_context: unknown, current: typeof actor, intent: Intent) =>
          current.employeeId === actorId &&
          intent.companyId === companyId &&
          layer.checkApprovalIntent(current, intent),
        projectRead: async (_context: unknown, _current: typeof actor, intent: Intent, value: unknown) =>
          layer.checkProjection(intent, value, value as Json),
        allowApproval: async (_context: unknown, approverUserId: string) => approverUserId === approverId,
      },
      identityService: {
        assertEnabled: async () => undefined,
        verifyBrowser: async () => approver,
        active: async (_tx: unknown, employeeId: string) => (employeeId === approverId ? approver : actor),
      },
      oauth: {
        authenticate: async (_tx: unknown, token: string) => {
          if (token !== "hmd-purchase-token") throw new Error("denied");
          return actor;
        },
        validateActor: async () => actor,
      },
      run: (_name: string, work: (context: unknown) => Promise<unknown>) => store.transaction(work),
      ttl: { approvalMs: 900_000 },
      allowSelfApproval: false,
    });
    const put = async (containerNumber: string, poNumber: string, marker: string) =>
      vault.put(actor, companyId, {
        name: `${marker}.xlsx`,
        mediaType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        bytes: await workbook(containerNumber, poNumber, marker),
      });
    const preview = async (
      ref: { fileId: string },
      containerNumber: string,
      _poNumber: string,
      extra: Record<string, unknown> = {}
    ) =>
      (
        await registry.call(service, "hmd-purchase-token", "hmd_purchase_import_preview", {
          companyId,
          input: { fileId: ref.fileId, containerNumber, supplierId, importDate: day, currency: "USD", ...extra },
        })
      ).data;
    const prepare = (view: { previewId: string; plan: unknown }, key: string) =>
      registry.call(service, "hmd-purchase-token", "hmd_purchase_import_post_prepare", {
        companyId,
        input: { previewId: view.previewId, plan: view.plan },
        idempotencyKey: key,
      });
    const approve = async (pending: { approvalId: string }) => {
      const review = await service.reviewApproval(pending.approvalId, "verified-browser-proof");
      await service.decideApproval(
        { approvalId: pending.approvalId, fingerprint: review.fingerprint, decision: "approve" },
        "verified-browser-proof"
      );
    };
    const execute = (view: { previewId: string; plan: unknown }, pending: { approvalId: string }, key: string) =>
      registry.call(service, "hmd-purchase-token", "hmd_purchase_import_post_execute", {
        companyId,
        input: { previewId: view.previewId, plan: view.plan },
        idempotencyKey: key,
        approvalId: pending.approvalId,
      });

    const scoped = await put(`CONT-${suffix}-scope`, `PO-${suffix}-scope`, "scope");
    const foreign = await registry.call(service, "hmd-purchase-token", "hmd_purchase_import_preview", {
      companyId,
      input: {
        fileId: scoped.fileId,
        containerNumber: `CONT-${suffix}-scope`,
        supplierId: otherSupplierId,
        importDate: day,
        currency: "USD",
      },
    });
    expect(foreign.data).toEqual({ status: "blocked", issues: [{ row: 0, code: "supplier_mismatch" }] });

    const firstRef = await put(`CONT-${suffix}-one`, `PO-${suffix}-one`, "one");
    const firstView = await preview(firstRef, `CONT-${suffix}-one`, `PO-${suffix}-one`);
    expect(firstView.plan.canonicalPlan).toMatchObject({ status: "ready", supplierCode: `SUP-${suffix}` });
    const firstPending = await prepare(firstView, `purchase-${suffix}-one`);
    await approve(firstPending);
    const altered = structuredClone(firstView);
    altered.plan.document.items[0].quantity = "3.000";
    await expect(execute(altered, firstPending, `purchase-${suffix}-one`)).rejects.toThrow();
    await db
      .update(roleFeaturePermissions)
      .set({ enabled: false })
      .where(
        and(
          eq(roleFeaturePermissions.companyId, companyId),
          eq(roleFeaturePermissions.role, "Manager"),
          eq(roleFeaturePermissions.featureKey, "act_import_data")
        )
      );
    await expect(execute(firstView, firstPending, `purchase-${suffix}-one`)).rejects.toThrow();
    await db
      .update(roleFeaturePermissions)
      .set({ enabled: true })
      .where(
        and(
          eq(roleFeaturePermissions.companyId, companyId),
          eq(roleFeaturePermissions.role, "Manager"),
          eq(roleFeaturePermissions.featureKey, "act_import_data")
        )
      );

    const before = await db
      .select({ id: purchaseOrders.id })
      .from(purchaseOrders)
      .where(eq(purchaseOrders.companyId, companyId));
    expect(before).toHaveLength(0);
    const committed = await execute(firstView, firstPending, `purchase-${suffix}-one`);
    expect(committed).toMatchObject({ status: "committed", replayed: false });
    const replay = await execute(firstView, firstPending, `purchase-${suffix}-one`);
    expect(replay).toMatchObject({ status: "committed", replayed: true });

    const [order] = await db
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.companyId, companyId), eq(purchaseOrders.poNumber, `PO-${suffix}-one`)));
    const lines = await db.select().from(poLineItems).where(eq(poLineItems.poId, order.id));
    const postedVouchers = await db
      .select()
      .from(vouchers)
      .where(
        and(
          eq(vouchers.companyId, companyId),
          inArray(vouchers.voucherNumber, [
            order.voucherId
              ? (
                  await db
                    .select({ number: vouchers.voucherNumber })
                    .from(vouchers)
                    .where(eq(vouchers.id, order.voucherId))
                )[0].number
              : "",
            `GIT-PO-${order.id}`,
          ])
        )
      );
    const entries = await db
      .select()
      .from(voucherEntries)
      .where(
        inArray(
          voucherEntries.voucherId,
          postedVouchers.map((row) => row.id)
        )
      );
    const logs = await db.select().from(importLogs).where(eq(importLogs.containerId, order.containerId));
    const audits = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.companyId, companyId),
          eq(auditLog.tableName, "purchase_orders"),
          eq(auditLog.recordId, order.id)
        )
      );
    expect(lines).toEqual([
      expect.objectContaining({ stockItemId: itemId, quantity: "2.000", rate: "5.00", lineTotal: "10.00" }),
    ]);
    expect(postedVouchers.map((row) => row.voucherNumber)).toContain(`GIT-PO-${order.id}`);
    expect(entries.reduce((sum, row) => sum + Number(row.debitAmount), 0)).toBeCloseTo(22, 2);
    expect(entries.reduce((sum, row) => sum + Number(row.creditAmount), 0)).toBeCloseTo(22, 2);
    expect(logs).toHaveLength(1);
    expect(audits).toHaveLength(1);

    const concurrentContainer = `CONT-${suffix}-race`;
    const concurrentPo = `PO-${suffix}-race`;
    const raceRefA = await put(concurrentContainer, concurrentPo, "race-a");
    const raceRefB = await put(concurrentContainer, concurrentPo, "race-b");
    const raceViewA = await preview(raceRefA, concurrentContainer, concurrentPo);
    const raceViewB = await preview(raceRefB, concurrentContainer, concurrentPo);
    const racePendingA = await prepare(raceViewA, `purchase-${suffix}-race-a`);
    const racePendingB = await prepare(raceViewB, `purchase-${suffix}-race-b`);
    await approve(racePendingA);
    await approve(racePendingB);
    const race = await Promise.allSettled([
      execute(raceViewA, racePendingA, `purchase-${suffix}-race-a`),
      execute(raceViewB, racePendingB, `purchase-${suffix}-race-b`),
    ]);
    expect(race.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(race.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(await db.select().from(containers).where(eq(containers.containerNumber, concurrentContainer))).toHaveLength(
      1
    );

    const rollbackContainer = `CONT-${suffix}-rollback`;
    const rollbackPo = `PO-${suffix}-rollback`;
    const rollbackRef = await put(rollbackContainer, rollbackPo, "rollback");
    const rollbackView = await preview(rollbackRef, rollbackContainer, rollbackPo);
    const rollbackPending = await prepare(rollbackView, `purchase-${suffix}-rollback`);
    await approve(rollbackPending);
    await isolated.query(
      `CREATE OR REPLACE FUNCTION hmd_force_purchase_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='import' AND NEW.table_name='purchase_orders' THEN RAISE EXCEPTION 'forced HMD purchase audit failure'; END IF; RETURN NEW; END $$`
    );
    await isolated.query(
      `CREATE TRIGGER hmd_force_purchase_audit_failure BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION hmd_force_purchase_audit_failure()`
    );
    await expect(execute(rollbackView, rollbackPending, `purchase-${suffix}-rollback`)).rejects.toThrow();
    expect(await db.select().from(containers).where(eq(containers.containerNumber, rollbackContainer))).toHaveLength(0);
    expect(
      await db
        .select()
        .from(purchaseOrders)
        .where(and(eq(purchaseOrders.companyId, companyId), eq(purchaseOrders.poNumber, rollbackPo)))
    ).toHaveLength(0);
    await isolated.query("DROP TRIGGER hmd_force_purchase_audit_failure ON audit_log");
    await isolated.query("DROP FUNCTION hmd_force_purchase_audit_failure() CASCADE");
    const afterRollback = await execute(rollbackView, rollbackPending, `purchase-${suffix}-rollback`);
    expect(afterRollback).toMatchObject({ status: "committed", replayed: false });
    await db.insert(stockItems).values({ companyId, code: `B-${suffix}`, name: "Second", uom: "EA", active: true });
    const multiNumber = `MULTI-${suffix}`,
      multiPo = `PO-${suffix}-multi`,
      multiKey = `purchase-${suffix}-multi`;
    const multiRef = await put(multiNumber, multiPo, "multi");
    const multiView = await preview(multiRef, multiNumber, multiPo);
    expect(multiView.plan.canonicalPlan.orders).toMatchObject([
      { poNumber: multiPo, itemsTotal: "10.00", charges: { freight: "0.33" }, grandTotal: "10.33" },
      { poNumber: multiPo + "-B", itemsTotal: "20.00", charges: { freight: "0.67" }, grandTotal: "20.67" },
    ]);
    const multiPending = await prepare(multiView, multiKey);
    await approve(multiPending);
    const changed = structuredClone(multiView);
    changed.plan.canonicalPlan.orders[1].charges.freight = "0.68";
    await expect(execute(changed, multiPending, multiKey)).rejects.toThrow();
    await isolated.query(
      `CREATE OR REPLACE FUNCTION hmd_force_purchase_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='import' AND NEW.table_name='purchase_orders' AND (SELECT po_number FROM purchase_orders WHERE id=NEW.record_id::integer) LIKE '%-B' THEN RAISE EXCEPTION 'second PO failure'; END IF; RETURN NEW; END $$`
    );
    await isolated.query(
      "CREATE TRIGGER hmd_force_purchase_audit_failure BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION hmd_force_purchase_audit_failure()"
    );
    await expect(execute(multiView, multiPending, multiKey)).rejects.toThrow();
    expect(await db.select().from(containers).where(eq(containers.containerNumber, multiNumber))).toHaveLength(0);
    await isolated.query("DROP FUNCTION hmd_force_purchase_audit_failure() CASCADE");
    const multiResult = await execute(multiView, multiPending, multiKey);
    expect(multiResult).toMatchObject({ status: "committed", replayed: false });
    expect(await execute(multiView, multiPending, multiKey)).toMatchObject({
      receiptId: multiResult.receiptId,
      replayed: true,
    });
    const rows = await db
      .select({
        number: purchaseOrders.poNumber,
        freight: purchaseOrders.freight,
        amount: vouchers.totalAmount,
        item: poLineItems.itemName,
      })
      .from(purchaseOrders)
      .innerJoin(containers, eq(containers.id, purchaseOrders.containerId))
      .innerJoin(vouchers, eq(vouchers.id, purchaseOrders.voucherId))
      .innerJoin(poLineItems, eq(poLineItems.poId, purchaseOrders.id))
      .where(and(eq(purchaseOrders.companyId, companyId), eq(containers.containerNumber, multiNumber)))
      .orderBy(purchaseOrders.id);
    expect(rows).toEqual([
      { number: multiPo, freight: "0.33", amount: "10.33", item: "Synthetic purchase item" },
      { number: multiPo + "-B", freight: "0.67", amount: "20.67", item: "Second" },
    ]);
    await db.update(companies).set({ displayCurrency: "ZMW" }).where(eq(companies.id, companyId));
    await isolated.query(
      "insert into exchange_rates(company_id,from_currency,to_currency,rate,effective_date) values($1,'USD','ZMW',25,$2)",
      [companyId, day]
    );
    const kw = "KW-" + suffix,
      refFx = await put(kw, kw, "kwacha");
    expect(await preview(refFx, kw, kw, { currency: "ZMW", exchangeRate: "26" })).toMatchObject({ status: "blocked" });
    const fx = await preview(refFx, kw, kw, { currency: "ZMW", exchangeRate: "25" });
    expect(fx.plan.canonicalPlan.orders[0]).toMatchObject({ itemsTotal: "0.40", grandTotal: "1.40" });
    const fxPending = await prepare(fx, kw);
    await approve(fxPending);
    await execute(fx, fxPending, kw);
    expect(
      (
        await isolated.query(
          "select p.native_items_total,p.items_total,p.native_freight,p.freight,l.native_rate,l.rate from purchase_orders p join po_line_items l on p.id=l.po_id where p.company_id=$1 and p.po_number=$2",
          [companyId, kw]
        )
      ).rows
    ).toMatchObject([
      {
        native_items_total: "10.00",
        items_total: "0.40",
        native_freight: "25.00",
        freight: "1.00",
        native_rate: "5.00",
        rate: "0.20",
      },
    ]);
    const ex = "EX-" + suffix,
      extRef = await put(ex, ex, "extensions");
    const extra = {
      allowNegativeQuantities: true,
      newItems: [{ row: 4, uom: "EA" }],
      newAliases: [{ row: 5, stockItemId: itemId }],
    };
    await expect(preview(extRef, ex, ex, extra)).rejects.toThrow();
    await isolated.query("update user_company_roles set role='Admin' where company_id=$1 and user_id=$2", [
      companyId,
      actorId,
    ]);
    const ext = await preview(extRef, ex, ex, extra);
    expect(ext.plan.canonicalPlan.orders[0].grandTotal).toBe("20.00");
    const pendingEx = await prepare(ext, ex);
    await approve(pendingEx);
    expect(
      (await isolated.query("select id from stock_items where company_id=$1 and code=$2", [companyId, "NEW-" + suffix]))
        .rowCount
    ).toBe(0);
    await execute(ext, pendingEx, ex);
    expect(
      (
        await isolated.query(
          "select quantity,line_total from po_line_items l join purchase_orders p on p.id=l.po_id where p.company_id=$1 and p.po_number=$2 and l.quantity<0",
          [companyId, ex]
        )
      ).rows
    ).toEqual([{ quantity: "-1.000", line_total: "-2.00" }]);
    expect(
      (
        await isolated.query(
          "select stock_item_id from stock_item_code_aliases where company_id=$1 and alias_code=$2",
          [companyId, "ALT-" + suffix]
        )
      ).rows
    ).toEqual([{ stock_item_id: itemId }]);
    expect(
      (await isolated.query("select id from stock_items where company_id=$1 and code=$2", [companyId, "NEW-" + suffix]))
        .rowCount
    ).toBe(1);
  });
});
