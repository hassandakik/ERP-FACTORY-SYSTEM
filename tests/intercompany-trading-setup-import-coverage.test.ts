/**
 * Properties -> ERP container trading: setup lookup, the trusted-pair scope and
 * the first posting step of the workbook import (getTradingSetup.ts), driven
 * through postIntercompanyImport with an in-memory parsed workbook on the
 * intercompany trade fixture, inside one rolled-back transaction per test.
 *
 * Refusals first: wrong role, a non-Properties source, disabled or missing
 * relationships, a destination outside the user's companies, a replayed file,
 * an existing container, a foreign or mismatched external supplier, mistyped
 * or shared accounts, a wrong partner supplier, a non-USD destination and a
 * mapping that changed after preview. Each refusal leaves no import batch.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { db } from "../server/db";
import { autoProvisionTradingRelationship } from "../server/services/intercompany/trading-provisioning/tradingAccountProvisioning";
import { postIntercompanyImport } from "../server/services/intercompany/containerTradingImport";
import {
  assertUsdPair,
  eligibleDestinations,
  getTradingSetup,
  postIntercompanyImportTxStep1,
  validatedAccounts,
  withinTrustedPair,
  type Policy,
} from "../server/services/intercompany/getTradingSetup";
import type { WorkbookPreview } from "../server/services/intercompany/container-trading-workbook/containerTradingWorkbook";
import { validateWorkbookSelections } from "../server/services/intercompany/container-trading-workbook/containerTradingWorkbook";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";
import { runWithCompanyRequestRuntimeContext } from "../server/services/security/companyRequestRuntimeContext";

function world<T>(work: (w: IntercompanyTradeWorld) => Promise<T>) {
  return withRolledBackPool(async (client) => work(await createIntercompanyTradeWorld(client)));
}

/** A one-container, one-line workbook whose only item is verified Properties stock. */
async function workbook(
  w: IntercompanyTradeWorld,
  overrides: { supplierCode?: string; container?: string; poNumber?: string } = {}
) {
  const code = `SI-${w.tag}`;
  await w.q(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Bales', 'kg') ON CONFLICT DO NOTHING`,
    [w.sourceCompanyId, code]
  );
  const [ext] = await w.q<{ code: string }>(`SELECT code FROM suppliers WHERE id = $1`, [w.externalSupplierId]);
  const containerNumber = overrides.container ?? `${w.tag}NEW`;
  const supplierCode = overrides.supplierCode ?? ext.code;
  const poNumber = overrides.poNumber ?? "PO-1";
  const preview: WorkbookPreview = {
    fileName: "trade.xlsx",
    sha256: createHash("sha256").update(`${w.tag}${containerNumber}`).digest("hex"),
    md5: createHash("md5").update(`${w.tag}${containerNumber}`).digest("hex"),
    rowCount: 1,
    containers: [
      {
        containerNumber,
        supplierCode,
        itemsCount: 1,
        posCount: 1,
        itemsTotal: 10,
        charges: { freight: 0, surcharge: 0, fumigation: 0, discount: 0, documentCharges: 0 },
        chargesTotal: 0,
        grandTotal: 10,
        pos: [poNumber],
        items: [
          {
            rowNum: 2,
            poNumber,
            containerNumber,
            supplierCode,
            barcode: code,
            stockItemId: null,
            itemName: "Bales",
            quantity: 2,
            rate: 5,
            lineTotal: 10,
            currency: "USD",
            currencyExplicit: true,
            freight: 0,
            surcharge: 0,
            fumigation: 0,
            discount: 0,
            documentCharges: 0,
          },
        ],
      },
    ],
  };
  const input = {
    externalSupplierId: w.externalSupplierId,
    importDate: "2026-06-01",
    selections: [{ containerNumber, relationshipId: w.relationshipId, chargesConfirmed: true }],
  };
  return { preview, input };
}

const batches = async (w: IntercompanyTradeWorld) =>
  Number(
    (
      await w.q<{ n: number }>(
        `SELECT count(*)::int AS n FROM intercompany_import_batches WHERE source_company_id = $1`,
        [w.sourceCompanyId]
      )
    )[0].n
  );

async function importAs(
  w: IntercompanyTradeWorld,
  wb: Awaited<ReturnType<typeof workbook>>,
  opts: { role?: string; userId?: string; sourceCompanyId?: number } = {}
) {
  return postIntercompanyImport({
    sourceCompanyId: opts.sourceCompanyId ?? w.sourceCompanyId,
    userId: opts.userId ?? w.userId,
    username: "owner",
    role: opts.role ?? "Owner",
    preview: wb.preview,
    input: wb.input,
  });
}

async function refused(w: IntercompanyTradeWorld, run: () => Promise<unknown>, pattern: RegExp, status = 400) {
  const before = await batches(w);
  await expect(run()).rejects.toMatchObject({ status, message: expect.stringMatching(pattern) });
  expect(await batches(w)).toBe(before);
}

describe("trading setup and destinations", () => {
  it("lists the owned ERP destinations with their accounts, suppliers and policies", () =>
    world(async (w) => {
      const setup = await getTradingSetup(w.sourceCompanyId, w.userId, "Owner");
      expect(setup.destinations.map((d) => d.id)).toEqual([w.destinationCompanyId]);
      expect(setup.accounts.map((a) => a.id)).toEqual(
        expect.arrayContaining([w.accounts.sourceReceivableAccountId, w.accounts.destinationGitAccountId])
      );
      expect(setup.suppliers.map((s) => s.id)).toEqual(
        expect.arrayContaining([w.externalSupplierId, w.partnerSupplierId])
      );
      expect(setup.policies.map((p) => p.id)).toEqual([w.relationshipId]);
    }));

  it("lets a Developer see every active ERP company, and refuses other roles and non-Properties sources", () =>
    world(async (w) => {
      const all = await eligibleDestinations(w.sourceCompanyId, w.userId, "Developer");
      expect(all.map((d) => d.id)).toContain(w.destinationCompanyId);
      expect(all.every((d) => d.companyType === "erp")).toBe(true);
      const loner = await w.otherUser([[w.sourceCompanyId, "Owner"]]);
      expect(await eligibleDestinations(w.sourceCompanyId, loner, "Owner")).toEqual([]);
      await expect(getTradingSetup(w.sourceCompanyId, w.userId, "Admin")).rejects.toThrow(
        /Properties Admin assignment/
      );
      const admin = await w.otherUser([
        [w.sourceCompanyId, "Admin"],
        [w.destinationCompanyId, "Admin"],
      ]);
      expect((await getTradingSetup(w.sourceCompanyId, admin, "Admin")).destinations.map((d) => d.id)).toEqual([
        w.destinationCompanyId,
      ]);
      await expect(eligibleDestinations(w.sourceCompanyId, admin, "Admin")).rejects.toThrow(
        /Only Owners and Developers/
      );
      const adminWithoutDestination = await w.otherUser([[w.sourceCompanyId, "Admin"]]);
      expect((await getTradingSetup(w.sourceCompanyId, adminWithoutDestination, "Admin")).destinations).toEqual([]);
      await expect(getTradingSetup(w.destinationCompanyId, w.userId, "Owner")).rejects.toThrow(
        /only from an active Properties company/
      );
    }));
});

describe("trusted pair scope and account checks", () => {
  it("refuses a tenant scope of another company and widens a request context to the destinations", async () => {
    expect(() =>
      runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(7, [7]), () =>
        withinTrustedPair(5, [6], async () => 1)
      )
    ).toThrow(/Company context differs/);
    const seen = await runWithCompanyRequestRuntimeContext(
      { userId: "u", companyId: 5, role: "Owner", method: "GET", path: "/x", developerBypass: false },
      () => withinTrustedPair(5, [6, 8], async () => "ok")
    );
    expect(seen).toBe("ok");
    expect(await withinTrustedPair(5, [6], async () => "plain")).toBe("plain");
  });

  it("checks every mapped account's company and type, and that both companies are USD-based", () => {
    const policy = {
      sourceCompanyId: 1,
      destinationCompanyId: 2,
      sourceReceivableAccountId: 10,
      destinationPayableAccountId: 20,
      sourceSalesAccountId: 11,
      sourcePurchaseAccountId: 12,
      sourceCostAccountId: 13,
      sourceChargeAccrualAccountId: 14,
      destinationGitAccountId: 21,
    } as Policy;
    const acct = (id: number, companyId: number, accountType: string, deletedAt: Date | null = null) => ({
      id,
      companyId,
      accountType,
      deletedAt,
    });
    const all = [
      acct(10, 1, "Asset"),
      acct(20, 2, "Liability"),
      acct(11, 1, "Income"),
      acct(12, 1, "Expense"),
      acct(13, 1, "Cost of Sales"),
      acct(14, 1, "Liability"),
      acct(21, 2, "Asset"),
    ];
    expect(validatedAccounts(policy, all)).toEqual({
      ar: 10,
      ap: 20,
      sales: 11,
      purchase: 12,
      cogs: 13,
      charges: 14,
      git: 21,
    });
    expect(() => validatedAccounts(policy, [...all.slice(1), acct(10, 1, "Asset", new Date())])).toThrow(/Receivable/);
    expect(() => validatedAccounts({ ...policy, sourceSalesAccountId: 12 }, all)).toThrow(/Sales must be/);
    expect(() => assertUsdPair({ baseCurrency: null }, { baseCurrency: "usd" })).not.toThrow();
    expect(() => assertUsdPair({ baseCurrency: "USD" }, { baseCurrency: "ZMW" })).toThrow(/USD-base/);
  });
});

describe("container import refusals before posting", () => {
  it("refuses wrong roles, sources, relationships and destinations", () =>
    world(async (w) => {
      const wb = await workbook(w);
      await refused(w, () => importAs(w, wb, { role: "Manager" }), /Only Owners and Developers/);
      await refused(w, () => importAs(w, wb, { sourceCompanyId: w.destinationCompanyId }), /Properties company/);
      const loner = await w.otherUser([[w.sourceCompanyId, "Owner"]]);
      await refused(w, () => importAs(w, wb, { userId: loner }), /do not have access to the destination/);
      await w.q(`UPDATE intercompany_relationship_policies SET trade_enabled = FALSE WHERE id = $1`, [
        w.relationshipId,
      ]);
      await refused(w, () => importAs(w, wb), /disabled for this relationship/);
      const missing = {
        ...wb,
        input: { ...wb.input, selections: [{ ...wb.input.selections[0], relationshipId: 999999999 }] },
      };
      await refused(w, () => importAs(w, missing), /Select configured relationships/);
    }));

  it("refuses a replayed file, a legacy import of the same bytes and an existing container", () =>
    world(async (w) => {
      const wb = await workbook(w);
      await w.q(
        `INSERT INTO intercompany_import_batches (source_company_id, file_name, file_sha256, request_fingerprint, state, created_by)
         VALUES ($1, 'old.xlsx', $2, md5('x') || md5('y'), 'confirmed', $3)`,
        [w.sourceCompanyId, wb.preview.sha256, w.userId]
      );
      await refused(w, () => importAs(w, wb), /already been imported/, 409);
      await w.q(`DELETE FROM intercompany_import_batches WHERE file_sha256 = $1`, [wb.preview.sha256]);

      await w.q(
        `INSERT INTO import_logs (file_name, file_hash, row_count, status) VALUES ('legacy.xlsx', $1, 1, 'completed')`,
        [wb.preview.md5]
      );
      await refused(w, () => importAs(w, wb), /already been imported/, 409);
      await w.q(`DELETE FROM import_logs WHERE file_hash = $1`, [wb.preview.md5]);

      await w.trade("A");
      const clash = await workbook(w, { container: `${w.tag.toLowerCase()}a `.trim() });
      await refused(w, () => importAs(w, clash), /Container already exists/, 409);
    }));

  it("refuses a foreign or mismatched external supplier", () =>
    world(async (w) => {
      const wb = await workbook(w);
      const foreign = { ...wb, input: { ...wb.input, externalSupplierId: w.partnerSupplierId } };
      await refused(w, () => importAs(w, foreign), /External supplier must belong/);
      const mismatched = await workbook(w, { supplierCode: "SOMEONE-ELSE" });
      await refused(w, () => importAs(w, mismatched), /does not match the selected Properties supplier/);
    }));

  it("refuses mistyped or shared accounts, a wrong partner supplier and a non-USD destination", () =>
    world(async (w) => {
      const wb = await workbook(w);
      const setPolicy = (column: "source_sales_account_id" | "source_cost_account_id", value: number) =>
        w.q(
          column === "source_sales_account_id"
            ? `UPDATE intercompany_relationship_policies SET source_sales_account_id = $2 WHERE id = $1`
            : `UPDATE intercompany_relationship_policies SET source_cost_account_id = $2 WHERE id = $1`,
          [w.relationshipId, value]
        );
      await setPolicy("source_sales_account_id", w.accounts.sourceReceivableAccountId);
      await refused(w, () => importAs(w, wb), /Sales must be a correctly typed account/);
      await setPolicy("source_sales_account_id", w.accounts.sourceSalesAccountId);
      await setPolicy("source_cost_account_id", w.accounts.sourcePurchaseAccountId);
      await refused(w, () => importAs(w, wb), /Purchases and COGS accounts must be distinct/);
      await setPolicy("source_cost_account_id", w.accounts.sourceCostAccountId);

      await w.q(`UPDATE suppliers SET legal_name = 'Somebody Else' WHERE id = $1`, [w.partnerSupplierId]);
      await refused(w, () => importAs(w, wb), /Destination supplier must be the source Properties company/);
      await w.q(`UPDATE suppliers SET legal_name = $2 WHERE id = $1`, [w.partnerSupplierId, w.sourceName]);

      await w.q(`UPDATE companies SET base_currency = 'ZMW' WHERE id = $1`, [w.destinationCompanyId]);
      await refused(w, () => importAs(w, wb), /USD-base companies/);
    }));

  it("keeps the verified supplier identity after its display name changes", () =>
    world(async (w) => {
      await importAs(w, await workbook(w));
      await w.q("UPDATE suppliers SET legal_name='LUBUMBASHI GOODS CREDIT' WHERE id=$1", [w.partnerSupplierId]);
      await importAs(w, await workbook(w, { container: w.tag + "RENAMED", poNumber: "PO-2" }));
      const rows = await w.q<{ supplier_id: number; legal_name: string }>(
        `SELECT p.supplier_id,s.legal_name FROM intercompany_trades t
         JOIN purchase_orders p ON p.id=t.destination_po_id
         JOIN suppliers s ON s.id=p.supplier_id AND s.company_id=p.company_id
         WHERE t.relationship_id=$1 ORDER BY p.id`,
        [w.relationshipId]
      );
      expect(rows).toEqual(Array(2).fill({ supplier_id: w.partnerSupplierId, legal_name: "LUBUMBASHI GOODS CREDIT" }));
      const wrong = await w.supplier(w.destinationCompanyId, "UNRELATED", "An unrelated vendor");
      await w.q("UPDATE intercompany_relationship_policies SET destination_supplier_id=$2 WHERE id=$1", [
        w.relationshipId,
        wrong,
      ]);
      const third = await workbook(w, { container: w.tag + "BADLINK", poNumber: "PO-3" });
      await refused(w, () => importAs(w, third), /Destination supplier must be the source Properties company/);
    }));

  it("accepts a registered cutover resale supplier on the first Excel import despite a name difference", () =>
    world(async (w) => {
      const wb = await workbook(w);
      // A different name without registered identity is still refused.
      await w.q("UPDATE companies SET name=$2 WHERE id=$1", [w.sourceCompanyId, w.sourceName + " Renamed"]);
      await refused(w, () => importAs(w, wb), /Destination supplier must be the source Properties company/);

      const parentCredit = await w.ledger(w.destinationCompanyId, "NEW-PARENT", "Liability");
      const parentReceivable = await w.ledger(w.sourceCompanyId, "NEW-CHILD", "Asset");
      await w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [w.sourceCompanyId, w.destinationCompanyId]);
      await w.q(
        "INSERT INTO system_settings(key,value) VALUES('parentCompanyId',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        [String(w.sourceCompanyId)]
      );
      await w.q(
        "INSERT INTO company_settings(company_id,parent_credit_account_id) VALUES($1,$2) ON CONFLICT(company_id) DO UPDATE SET parent_credit_account_id=excluded.parent_credit_account_id",
        [w.destinationCompanyId, parentCredit]
      );
      await w.q(
        `INSERT INTO properties_purchasing_enrollments(erp_company_id,properties_company_id,relationship_id,new_child_credit_account_id,new_parent_receivable_account_id,cutover_digest,effective_date)
        VALUES($1,$2,$3,$4,$5,repeat('e',64),'2026-06-01')`,
        [w.destinationCompanyId, w.sourceCompanyId, w.relationshipId, parentCredit, parentReceivable]
      );
      // Enrollment alone is not sufficient: only the exact resale reporting pair proves the creditor.
      await refused(w, () => importAs(w, wb), /Destination supplier must be the source Properties company/);
      await w.q(
        `INSERT INTO properties_cutover_reporting_pairs(erp_company_id,pair_kind,left_company_id,left_ledger_account_id,right_company_id,right_supplier_id,cutover_digest,effective_date)
        VALUES($1,'resale',$2,$3,$1,$4,repeat('e',64),'2026-06-01')`,
        [w.destinationCompanyId, w.sourceCompanyId, w.accounts.sourceReceivableAccountId, w.partnerSupplierId]
      );

      expect(await batches(w)).toBe(0);
      await importAs(w, wb);
      expect(await batches(w)).toBe(1);
      const rows = await w.q<{ supplier_id: number; credited: string }>(
        `SELECT p.supplier_id, ve.credit_amount::text AS credited FROM intercompany_trades t
         JOIN purchase_orders p ON p.id=t.destination_po_id AND p.company_id=t.destination_company_id
         JOIN voucher_entries ve ON ve.voucher_id=p.voucher_id AND ve.company_id=p.company_id AND ve.supplier_id=p.supplier_id
         WHERE t.relationship_id=$1 AND ve.credit_amount>0`,
        [w.relationshipId]
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].supplier_id).toBe(w.partnerSupplierId);
      expect(Number(rows[0].credited)).toBe(10);
    }));

  it("refuses a mapping that changed after the preview was taken", () =>
    world(async (w) => {
      const wb = await workbook(w);
      const plans = validateWorkbookSelections(wb.preview, wb.input);
      const [policy] = await w.q(`SELECT version FROM intercompany_relationship_policies WHERE id = $1`, [
        w.relationshipId,
      ]);
      const setup = await getTradingSetup(w.sourceCompanyId, w.userId, "Owner");
      const stale = setup.policies.map((p) => ({ ...p, version: Number(policy.version) - 1 }));
      await refused(
        w,
        () =>
          db.transaction((tx) =>
            postIntercompanyImportTxStep1(tx, {
              sourceCompanyId: w.sourceCompanyId,
              userId: w.userId,
              username: "owner",
              preview: wb.preview,
              input: wb.input,
              ids: [w.relationshipId],
              destinations: [w.destinationCompanyId],
              plans,
              policies: stale,
            })
          ),
        /mapping changed during import/
      );
    }));
});

describe("container import posting", () => {
  it("imports the container, reusing the verified destination stock item", () =>
    world(async (w) => {
      const wb = await workbook(w);
      const result = await importAs(w, wb);
      expect(result).toMatchObject({
        success: true,
        containerCount: 1,
        totalIntercompanyCost: "10.00",
        createdDestinationStockItems: 0,
        reusedDestinationStockLines: 1,
      });
      expect(await batches(w)).toBe(1);
    }));

  it("creates a missing destination stock item from the Properties item and audits it", () =>
    world(async (w) => {
      const wb = await workbook(w);
      await w.q(`UPDATE stock_items SET code = $2, name = 'Old bales' WHERE id = $1`, [w.stockItemId, `OLD-${w.tag}`]);
      const result = await importAs(w, wb);
      expect(result.createdDestinationStockItems).toBe(1);
      const created = await w.q(`SELECT id FROM stock_items WHERE company_id = $1 AND code = $2`, [
        w.destinationCompanyId,
        `SI-${w.tag}`,
      ]);
      expect(created).toHaveLength(1);
      const audit = await w.q(
        `SELECT 1 FROM audit_log WHERE table_name = 'stock_items' AND action = 'create' AND record_id = $1`,
        [created[0].id]
      );
      expect(audit).toHaveLength(1);
      // A created destination item starts empty: the import posts its stock, not an opening.
      const [item] = await w.q(
        `SELECT opening_qty::numeric AS qty, opening_value::numeric AS value, selling_price::numeric AS price
         FROM stock_items WHERE id = $1`,
        [created[0].id]
      );
      expect([Number(item.qty), Number(item.value), Number(item.price)]).toEqual([0, 0, 0]);
      const [event] = await w.q<{ payload: Record<string, unknown> }>(
        `SELECT payload FROM intercompany_audit_events
         WHERE source_company_id = $1 AND event_type = 'container-import-confirmed'`,
        [w.sourceCompanyId]
      );
      expect(event.payload.autoCreatedDestinationStockItemIds).toEqual([created[0].id]);
    }));

  it("eliminates the at-cost internal sale against its cost in the source books", () =>
    world(async (w) => {
      await importAs(w, await workbook(w));
      // d2aa0da8: the external purchase, the at-cost resale and the cost release
      // with technical netting are posted as one source Purchase voucher whose
      // lines already net. No internal sales, COGS or purchases line is booked
      // in the source company, so no internal profit can remain.
      const internal = await w.q(
        `SELECT entry.ledger_account_id
         FROM voucher_entries entry JOIN vouchers voucher ON voucher.id = entry.voucher_id
         WHERE voucher.company_id = $1 AND entry.ledger_account_id IN ($2, $3, $4)`,
        [
          w.sourceCompanyId,
          w.accounts.sourceSalesAccountId,
          w.accounts.sourceCostAccountId,
          w.accounts.sourcePurchaseAccountId,
        ]
      );
      expect(internal).toEqual([]);
      const [event] = await w.q<{ payload: Record<string, unknown> }>(
        `SELECT payload FROM intercompany_audit_events
         WHERE source_company_id = $1 AND event_type = 'container-import-confirmed'`,
        [w.sourceCompanyId]
      );
      expect(event.payload.technicalProfitNetting).toBe(true);
      expect(event.payload.originalSupplierVoucherIds).toEqual([event.payload.sourcePurchaseVoucherId]);
      // What is left: Dr intercompany receivable / Cr the external supplier, at
      // the full confirmed landed cost.
      const lines = await w.q<{ ledger: number | null; supplier: number | null; debit: string; credit: string }>(
        `SELECT entry.ledger_account_id AS ledger, entry.supplier_id AS supplier,
                entry.debit_amount::numeric(14,2)::text AS debit, entry.credit_amount::numeric(14,2)::text AS credit
         FROM voucher_entries entry JOIN vouchers voucher ON voucher.id = entry.voucher_id
         WHERE voucher.company_id = $1 AND voucher.id = $2
         ORDER BY entry.debit_amount DESC`,
        [w.sourceCompanyId, event.payload.sourcePurchaseVoucherId]
      );
      expect(lines).toEqual([
        { ledger: w.accounts.sourceReceivableAccountId, supplier: null, debit: "10.00", credit: "0.00" },
        { ledger: null, supplier: w.externalSupplierId, debit: "0.00", credit: "10.00" },
      ]);
    }));

  it("creates no destination stock item when posting fails after it was planned", () =>
    world(async (w) => {
      const wb = await workbook(w);
      await w.q(`UPDATE stock_items SET code = $2, name = 'Old bales' WHERE id = $1`, [w.stockItemId, `OLD-${w.tag}`]);
      // Fail the import at its last write (the import audit event) for this source company only.
      await w.q(`SELECT set_config('test.ic_fail_company', $1, true)`, [String(w.sourceCompanyId)]);
      await w.q(`CREATE OR REPLACE FUNCTION pg_temp.ic_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.source_company_id::text = current_setting('test.ic_fail_company', true) THEN
            RAISE EXCEPTION 'injected audit failure';
          END IF;
          RETURN NEW;
        END $$`);
      await w.q(`CREATE TRIGGER ic_fail_audit BEFORE INSERT ON intercompany_audit_events
        FOR EACH ROW EXECUTE FUNCTION pg_temp.ic_fail_audit()`);
      const error = await importAs(w, wb).then(
        () => null,
        (failure: { message?: string; cause?: { message?: string } }) => failure
      );
      expect(`${error?.message} ${error?.cause?.message}`).toMatch(/injected audit failure/);
      await w.q(`DROP TRIGGER ic_fail_audit ON intercompany_audit_events`);
      expect(
        await w.q(`SELECT id FROM stock_items WHERE company_id = $1 AND code = $2`, [
          w.destinationCompanyId,
          `SI-${w.tag}`,
        ])
      ).toHaveLength(0);
      expect(await batches(w)).toBe(0);
    }));
});

describe("approved Jnah Goods Credit trading pair", () => {
  it("reuses the existing supplier and credits its statement once without changing the opening balance", () =>
    withRolledBackPool(async (client) => {
      const w = await createIntercompanyTradeWorld(client, { fixedCompanyIds: { source: 13, destination: 17 } });
      await w.q(`UPDATE companies SET name='★ HASSAN TRADING ★' WHERE id=$1`, [w.sourceCompanyId]);
      await w.q(
        `UPDATE suppliers SET code='JNAHGO', legal_name='JNAH GOODS CREDIT', opening_balance='33.00'
        WHERE id=$1`,
        [w.partnerSupplierId]
      );
      const first = await autoProvisionTradingRelationship({
        sourceCompanyId: w.sourceCompanyId,
        destinationCompanyId: w.destinationCompanyId,
        userId: w.userId,
        username: "owner",
        role: "Owner",
      });
      expect(first).toMatchObject({ status: "already_ready", createdSupplier: false, supplierId: w.partnerSupplierId });

      const wb = await workbook(w, { poNumber: "PO-SYNTHETIC-JNAH" });
      await importAs(w, wb);
      await expect(importAs(w, wb)).rejects.toMatchObject({ status: 409 });
      expect(await batches(w)).toBe(1);

      const credits = await w.q<{ supplier_id: number; credit: string; opening_balance: string }>(
        `SELECT entry.supplier_id, entry.credit_amount::text AS credit, s.opening_balance::text AS opening_balance
         FROM intercompany_trades t JOIN purchase_orders po ON po.id=t.destination_po_id
         JOIN voucher_entries entry ON entry.voucher_id=po.voucher_id AND entry.company_id=po.company_id
         JOIN suppliers s ON s.id=entry.supplier_id AND s.company_id=entry.company_id
         WHERE t.relationship_id=$1 AND entry.credit_amount>0`,
        [w.relationshipId]
      );
      expect(credits.map((row) => [row.supplier_id, Number(row.credit), Number(row.opening_balance)])).toEqual([
        [w.partnerSupplierId, 10, 33],
      ]);
    }));
});
