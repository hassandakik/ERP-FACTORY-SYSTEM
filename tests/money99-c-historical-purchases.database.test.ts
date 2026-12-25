/**
 * What is refused when old purchases are checked against their original
 * records: corrected freight, verified factory files, freight adjustments and
 * reversed payments. Everything is rolled back.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { db, type DbTransaction } from "../server/db";
import {
  executeLegacyPoFreightAdjustmentTx,
  previewLegacyPoFreightAdjustmentTx,
} from "../server/services/accounting/accountMigration/legacyPoFreightAdjustment";
import { withLegacyImportConsolidation } from "../server/services/intercompany/daybook-legacy-import-consolidation/daybookLegacyImportConsolidation";
import {
  assertVerifiedFactoryFile,
  localPurchasesAccountTx,
  lockVerifiedFactoryPartiesTx,
  type VerifiedFactoryPurchaseInput,
} from "../server/services/intercompany/import-verified-factory-purchase/importVerifiedFactoryPurchaseSteps";
import { verifyLegacySubsidiaryPurchase } from "../server/services/intercompany/payment-core/historicalPeriodicPurchaseEvidence";
import {
  rehearseHistoricalPaymentReversalTx,
  reverseMirroredPayment,
  type MirroredReversalInput,
} from "../server/services/intercompany/paymentSync";
import { stopDatabase } from "./helpers/databaseOutage";
import { createIntercompanyTradeWorld, type IntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { containerWorld, tenBales, type ContainerWorld } from "./helpers/money99CContainer";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { withRolledBackPool } from "./helpers/routedPoolClient";

afterEach(() => vi.unstubAllEnvs());

const erp = (work: (w: FactoryWorld, c: ContainerWorld) => Promise<void>) =>
  withFactoryWorld(async (w) => work(w, await containerWorld(w)), { companyType: "erp" });

describe("an old order whose supplier debt was already moved to the parent", () => {
  const PO = "PO-01";
  const BOX = "ABCD1234567";
  const order = {
    id: 1,
    companyId: 20,
    containerId: 55,
    poNumber: PO,
    supplierId: 7,
    voucherId: 3,
    currency: "USD",
    freightPaidBy: "supplier",
    freight: "20.00",
    freightOwnAccountId: null,
    freightParentAccountId: null,
    nativeLineCount: null,
    historicalExchangeRate: null,
  };
  const account = (id: number, companyId: number, code: string, accountType: string) => ({
    id,
    companyId,
    code,
    accountType,
    active: true,
    deletedAt: null,
  });
  const voucher = (id: number, companyId: number, voucherType: string, voucherNumber: string, voucherDate: string) => ({
    id,
    companyId,
    voucherType,
    voucherNumber,
    voucherDate,
    description: `PO ${PO} ${BOX}`,
    optional: false,
    deletedAt: null,
    reversalOfVoucherId: null,
    currency: "USD",
    effectiveDate: null,
    totalAmount: "100.00",
  });
  const leg = (
    companyId: number,
    voucherId: number,
    ledger: number | null,
    supplier: number | null,
    signed: number
  ) => ({
    companyId,
    voucherId,
    ledgerAccountId: ledger,
    supplierId: supplier,
    bankAccountId: null,
    fixedAssetId: null,
    employeeId: null,
    customerId: null,
    factorySupplierId: null,
    debitAmount: signed > 0 ? signed.toFixed(2) : "0",
    creditAmount: signed < 0 ? (-signed).toFixed(2) : "0",
    baseDebitAmount: null,
    baseCreditAmount: null,
    transactionCurrency: "USD",
  });
  const evidence = (transferDate = "2026-01-01") => ({
    inventoryCutovers: [
      { companyId: 20, cutover: null },
      { companyId: 10, cutover: null },
    ],
    pos: [{ id: 1, companyId: 20, poNumber: PO, voucherId: 3 }],
    supplierMasters: [{ id: 7, companyId: 10 }],
    ledgerMasters: [
      account(8, 20, "PURCHASES", "Expense"),
      account(10, 20, "PARENT", "Liability"),
      account(11, 10, "CHILD", "Asset"),
    ],
    settings: [{ companyId: 20, parentCreditAccountId: 10 }],
    links: [
      { sourceCompanyId: 10, destCompanyId: 20, sourceLedgerAccountId: 11, destLedgerAccountId: 10, active: true },
    ],
    physical: [{ id: 55, companyId: 20, containerNumber: BOX }],
    voucherRows: [
      voucher(3, 20, "Purchase", "LOCAL", "2026-01-01"),
      voucher(4, 10, "Journal", `IC-20-${PO}-SQLFIX-20260102`, "2026-01-01"),
      voucher(5, 20, "Journal", `INTERCO-${PO}`, transferDate),
    ],
    entries: [
      leg(20, 3, 8, null, 100),
      leg(20, 3, null, 7, -100),
      leg(10, 4, 11, null, 100),
      leg(10, 4, null, 7, -100),
      leg(20, 5, null, 7, 100),
      leg(20, 5, 10, null, -100),
    ],
    postingMarkers: [],
    parentMarkers: [],
  });
  const verify = (transfer: number, d = evidence()) =>
    verifyLegacySubsidiaryPurchase(d, order, 10, "100.00", "2026-02-01", {
      voucherId: 4,
      receivableAccountId: 11,
      evidence: "Owner reviewed the original journals",
      localCorrectionVoucherIds: [transfer],
    });

  it("is accepted with its one reviewed transfer of the same day", () => {
    expect(verify(5)).toMatchObject({ parentVoucherId: 4, localCorrectionVoucherIds: [5], supplierCredit: "100.00" });
  });

  it.each<[string, () => unknown, string]>([
    ["the transfer is the purchase itself", () => verify(3), "single supplier-to-parent correction is invalid"],
    [
      "the transfer has another date than the purchase",
      () => verify(5, evidence("2026-01-02")),
      "identity or date differs",
    ],
  ])("is refused when %s", (_reason, run, message) => {
    expect(run).toThrow(message);
  });
});

describe("a verified factory purchase", () => {
  const input = (w: FactoryWorld, supplierId: number, code: string): VerifiedFactoryPurchaseInput => ({
    erpCompanyId: w.companyId,
    userId: w.userId,
    username: "importer",
    identity: {
      factoryCompanyId: 1,
      factoryOrderId: 1,
      factoryDispatchId: 1,
      containerNumber: "MSCU-1",
      poNumber: "FD-1",
    },
    supplier: { companyId: w.companyId, code },
    container: {
      containerNumber: "MSCU-1",
      items: [],
      charges: {},
      itemsCount: 0,
      itemsTotal: 0,
      chargesTotal: 0,
      grandTotal: 0,
    },
    freightPaidBy: "supplier",
    freightParentAccountId: null,
    resolvedItems: [],
    supplierId,
    fileHash: "a".repeat(64),
    fileName: "export.xlsx",
    importDate: "2026-02-01",
  });
  const manifest = (stockItemId: number) => ({
    version: 1 as const,
    lines: [{ articleCode: "A1", stockItemId, quantity: 1, rate: "5.00", lineTotal: "5.00" }],
    goodsTotal: "5.00",
    chargesTotal: "0.00",
    invoiceTotal: "5.00",
    charges: { freight: "0", surcharge: "0", fumigation: "0", discount: "0", documentCharges: "0" },
  });

  it("is held unless the file, company, supplier and stock are the ones that were verified", () =>
    erp(async (w, c) => {
      const good = input(w, c.supplier, `${w.tag}SUP`);
      const names = new Map([["A1", "Shirts"]]);
      const lock = (over: Partial<VerifiedFactoryPurchaseInput>, stock = c.item, named = names) =>
        db.transaction((tx) => lockVerifiedFactoryPartiesTx(tx, { ...good, ...over }, manifest(stock), named));
      expect(() => assertVerifiedFactoryFile({ ...good, fileHash: "abc" })).toThrow("original file hash and name");
      expect(() => assertVerifiedFactoryFile({ ...good, fileName: " " })).toThrow("original file hash and name");
      expect((await lock({})).id).toBe(c.supplier);
      await expect(lock({ erpCompanyId: 2_000_000_000 })).rejects.toThrow("Verified USD ERP company is unavailable");
      await expect(lock({ supplier: { companyId: w.companyId, code: "OTHER" } })).rejects.toThrow("supplier changed");
      await expect(lock({}, 2_000_000_000)).rejects.toThrow("stock mapping or original descriptions changed");
      await expect(lock({}, c.item, new Map())).rejects.toThrow("stock mapping or original descriptions changed");
    }));

  it("is held while the Purchases account is switched off or named twice", () =>
    erp(async (w, c) => {
      const find = () => db.transaction((tx) => localPurchasesAccountTx(tx, w.companyId));
      expect((await find()).id).toBe(c.purchases);
      await w.q("UPDATE ledger_accounts SET active=false WHERE id=$1", [c.purchases]);
      await expect(find()).rejects.toThrow("Local Purchases account is unavailable");
      await c.insert("ledger_accounts", {
        company_id: w.companyId,
        code: `${w.tag}P2`,
        name: "Purchases",
        account_type: "Expense",
      });
      await expect(find()).rejects.toThrow("Ambiguous Purchases account");
    }));
});

describe("a freight adjustment of an old order", () => {
  it("needs a valid amount, a reason with evidence, and an order the parent paid freight for", () =>
    erp(async (w, c) => {
      const { poId } = await tenBales(c);
      const inTx = (work: (tx: DbTransaction) => Promise<unknown>) => db.transaction(work);
      const preview = (freightAfter: string, id = poId) =>
        inTx((tx) => previewLegacyPoFreightAdjustmentTx(tx, { poId: id, freightAfter }));
      await expect(preview("-1")).rejects.toMatchObject({ status: 400 });
      await expect(preview("1.005")).rejects.toMatchObject({ status: 400 });
      await expect(preview("5", 2_000_000_000)).rejects.toMatchObject({ status: 404 });
      await expect(preview("5")).rejects.toThrow("Only a protected legacy PO");
      const execute = inTx((tx) =>
        executeLegacyPoFreightAdjustmentTx(
          tx,
          { poId, freightAfter: "5", expectedDigest: "x", reason: "no", documentEvidence: "Carrier bill" },
          { userId: w.userId, username: "owner" }
        )
      );
      await expect(execute).rejects.toThrow("A reason and document evidence are required");
      const freight = await c.account(`${w.tag}FRT`, "Liability");
      const voucher = await c.insert("vouchers", {
        company_id: w.companyId,
        voucher_number: `${w.tag}PV`,
        voucher_type: "Purchase",
        voucher_date: "2026-01-01",
        total_amount: 600,
      });
      await w.q(
        "UPDATE purchase_orders SET freight_paid_by='parent', freight_parent_account_id=$1, voucher_id=$2 WHERE id=$3",
        [freight, voucher, poId]
      );
      await w.q(
        `INSERT INTO properties_cutover_po_history(po_id, company_id, original_po_number, original_purchase_voucher_id,
           status, cutover_digest) VALUES($1,$2,'OLD',$3,'recorded',$4)`,
        [poId, w.companyId, voucher, "a".repeat(64)]
      );
      await expect(preview("5")).rejects.toThrow("has not been handed over");
      expect(await w.q("SELECT id FROM vouchers WHERE company_id=$1", [w.companyId])).toEqual([{ id: voucher }]);
    }));
});

describe("payments and daybook lines between two companies", () => {
  const inWorld = (work: (w: IntercompanyTradeWorld) => Promise<void>) =>
    withRolledBackPool(async (client) => work(await createIntercompanyTradeWorld(client)));

  it("a payment is reversed only when both cash movements are confirmed, with a reason", () =>
    inWorld(async (w) => {
      const request: MirroredReversalInput = {
        paymentId: 2_000_000_000,
        requestKey: `${w.tag}-reverse`,
        reversalDate: "2026-06-05",
        reason: "Bank returned it",
        confirmedSourceReversal: true,
        confirmedDestinationReversal: true,
      };
      const refused = { code: "IC_PAYMENT_REVERSAL", status: 422 };
      await expect(
        reverseMirroredPayment({ ...request, confirmedDestinationReversal: false }, w.identity())
      ).rejects.toMatchObject(refused);
      await expect(reverseMirroredPayment({ ...request, reason: "x" }, w.identity())).rejects.toMatchObject(refused);
      const rehearse = (role: string) =>
        db.transaction((tx) => rehearseHistoricalPaymentReversalTx(tx, request, w.identity(w.sourceCompanyId, role)));
      await expect(rehearse("Owner")).rejects.toThrow("disposable Developer rehearsal only");
      await expect(rehearse("Developer")).rejects.toThrow("not found or outside company pair");
    }));

  it("the daybook still lists its vouchers when old imports cannot be looked up", () =>
    withFactoryWorld(async (w) => {
      const items = [{ _type: "voucher", data: { id: 5, companyId: w.companyId, description: "Posted text" } }];
      const outage = stopDatabase(w);
      const shown = await withLegacyImportConsolidation(items, w.companyId);
      outage.restore();
      expect(shown).toEqual(items);
    }));
});
