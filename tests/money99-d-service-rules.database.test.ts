/** Posting and audit helpers called the way their routes call them: what each one refuses, and what it leaves stored. */
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "../server/db";
import { toMoney } from "../server/lib/money";
import { storage } from "../server/storage";
import { syncContainerCharges } from "../server/services/containers/containerChargeSync";
import { linkedPoCharges } from "../server/routes/containers/purchaseOrderDetailCharges";
import {
  assertZmwPurchaseEditAllowed,
  convertNativeChargeEdits,
} from "../server/routes/containers/purchaseOrderZmwEdit";
import { loadSupplierSettlementReport } from "../server/services/factory/suppliers/balance/settlementPools";
import { initializeBalancesStep } from "../server/services/ledger/initializeBalancesStep";
import {
  capturePcLedgerAccountCreateTx,
  capturePcLedgerAccountUpdateTx,
  pcLedgerAccountBeforeTx,
} from "../server/routes/ledger/ledgerAccountPcCapture";
import { getVoucherEntriesBySupplierBatched } from "../server/services/performance/supplierVoucherEntryBatcher";
import { capturePcJournalEditTx } from "../server/services/vouchers/journalPcCapture";
import { journalWhatsAppPrompt } from "../server/routes/vouchers/journalWhatsAppPrompt";
import { paymentReceiptWhatsAppPrompt } from "../server/routes/vouchers/paymentReceiptWhatsAppPrompt";
import { capturePcPurchaseEditTx } from "../server/services/vouchers/purchasePcCapture";
import { capturePcReversalTx } from "../server/services/vouchers/reversalPcCapture";
import { defined } from "../shared/defined";
import { purchaseOrders } from "../shared/schema";
import { rowInserter } from "./helpers/insertRow";
import { whileChanging, whileFailing } from "./helpers/money99aRoute";
import { ledgerOf } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { strangerCompany } from "./helpers/money99dAlone";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";
const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });
const NOT_ON_A_PC = { statusCode: 423, message: "OFFLINE_PC_LOCAL_CHANGE_NOT_SUPPORTED" };

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a change made on an offline PC", () => {
  it("that cannot be sent to the cloud later is refused now", () =>
    erp(async (w) => {
      const actor = { userId: w.userId, username: w.username };
      const edit = { companyId: w.companyId, voucherId: 0, beforeSha256: "not a digest", actor };
      const journal = {
        voucherDate: DAY,
        entries: [],
        notes: null,
        currency: "USD",
        exchangeRate: null,
        effectiveDate: null,
      };
      const refused = (work: Parameters<typeof db.transaction>[0]) =>
        expect(db.transaction(work)).rejects.toMatchObject(NOT_ON_A_PC);
      await refused((tx) => capturePcJournalEditTx(tx, { ...edit, body: journal }));
      await refused((tx) =>
        capturePcPurchaseEditTx(tx, { ...edit, body: { voucherDate: DAY, description: "", items: [] } })
      );
      await refused((tx) =>
        capturePcReversalTx(tx, {
          ...edit,
          originalVoucherId: 0,
          reversalVoucherId: 0,
          mode: "exact",
          reversalDate: DAY,
          reason: null,
          description: null,
        })
      );
    }));

  it("to a ledger account starts from the account of the same company, and needs an identified user", () =>
    erp(async (w) => {
      const till = await ledgerOf(w, "TILL", "Cash");
      const actor = { userId: "", username: "" };
      const accountOf = (companyId: number) => db.transaction((tx) => pcLedgerAccountBeforeTx(tx, companyId, till));
      expect(await accountOf(w.companyId)).toBeNull();
      vi.stubEnv("OFFLINE_PC_LOCAL_MODE", "entry");
      const before = defined(await accountOf(w.companyId), "account");
      expect(before).toMatchObject({ id: till, code: "TILL" });
      expect(await accountOf(await strangerCompany(w))).toBeNull();
      const created = { ...before, id: 2_000_000_001 };
      await expect(db.transaction((tx) => capturePcLedgerAccountCreateTx(tx, created, actor))).rejects.toMatchObject(
        NOT_ON_A_PC
      );
      const renamed = { ...before, name: "Safe" };
      await expect(
        db.transaction((tx) => capturePcLedgerAccountUpdateTx(tx, before, renamed, actor))
      ).rejects.toMatchObject(NOT_ON_A_PC);
    }));
});

describe("a statement message offer after a voucher is saved", () => {
  it("is left out when it cannot be checked, and the voucher stays", () =>
    erp(async (w) => {
      const till = await ledgerOf(w, "TILL", "Cash");
      const entries = [{ accountId: till, accountType: "ledger" as const, amount: "5", type: "DR" as const }];
      const paid = { paymentAccountId: till, paymentAccountType: "ledger" as const, voucherDate: DAY, entries: [] };
      const offers = await whileFailing(w, /select/i, async () => [
        await paymentReceiptWhatsAppPrompt(w.companyId, 1, paid, "Payment", "create"),
        await paymentReceiptWhatsAppPrompt(w.companyId, 1, paid, "Receipt", "update"),
        await journalWhatsAppPrompt({
          companyId: w.companyId,
          voucherId: 1,
          voucherDate: DAY,
          entries,
          mainAccountId: till,
          mainAccountType: "ledger",
        }),
      ]);
      expect(offers.map((offer) => offer.prompt)).toEqual([false, false, false]);
    }));
});

describe("a purchase order", () => {
  it("in Kwacha is edited only at the rate it was posted with, and never by its item total", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const id = await s.insert("purchase_orders", {
        company_id: w.companyId,
        po_number: `${w.tag}PO`,
        container_id: await s.container(),
        supplier_id: await s.supplier(),
        currency: "USD",
        freight: "12.50",
      });
      const [order] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, id));
      const kwacha = { ...order, currency: "ZMW" };
      expect(() => assertZmwPurchaseEditAllowed(kwacha, {})).toThrow("Original Kwacha purchase FX is unresolved");
      expect(() => convertNativeChargeEdits(kwacha, { itemsTotal: "5" })).toThrow("ZMW item totals are derived");
      expect(linkedPoCharges(order)).toMatchObject({ freight: "12.50", surcharge: "0.00" });
    }));

  it("whose charge becomes zero drops that charge from its container", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const container = await s.container();
      const charges = () =>
        w.q("SELECT charge_type, amount::float8 AS amount FROM container_charges WHERE container_id = $1", [container]);
      await syncContainerCharges(db, container, [{ chargeType: "Freight", amount: toMoney("5") }]);
      expect(await charges()).toEqual([{ charge_type: "Freight", amount: 5 }]);
      await syncContainerCharges(db, container, [{ chargeType: "Freight", amount: toMoney("0") }]);
      expect(await charges()).toEqual([]);
    }));
});

describe("supplier balances", () => {
  it("fail for every caller of a batch when the lines cannot be read", () =>
    erp(async (w) => {
      const asked = await whileFailing(w, /voucher_entries/, () =>
        Promise.allSettled([1, 2].map((id) => getVoucherEntriesBySupplierBatched(id, w.companyId)))
      );
      expect(asked.map((answer) => answer.status)).toEqual(["rejected", "rejected"]);
    }));

  it("asked for the names only carry no amounts", () =>
    withFactoryWorld(async (w) => {
      const supplier = await rowInserter(w.one)("factory_suppliers", { company_id: w.companyId, name: "Goods" });
      const report = await loadSupplierSettlementReport(
        w.companyId,
        { includeOtw: true, asOf: undefined, knownAt: undefined, configuredFxRates: {} },
        true
      );
      expect(report.suppliersList.map((row) => row.id)).toEqual([supplier]);
      expect(report.containers).toEqual([]);
    }));
});

describe("import charges", () => {
  it("are zero when their account disappears while the balances are read", () =>
    erp(async (w) => {
      const parent = await ledgerOf(w, "IMPORT_CHARGES", "Expense");
      const company = defined(
        (await storage.getAllCompanies()).find((row) => row.id === w.companyId),
        "company"
      );
      const balance = await whileChanging(
        w,
        /"ledger_accounts"\."parent_id" = /,
        ["DELETE FROM ledger_accounts WHERE id = $1", [parent]],
        async () => initializeBalancesStep({ company })
      );
      expect(balance).toBeDefined();
      expect(await w.q("SELECT id FROM ledger_accounts WHERE company_id = $1", [w.companyId])).toEqual([]);
    }));
});
