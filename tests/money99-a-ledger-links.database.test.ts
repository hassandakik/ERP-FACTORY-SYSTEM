/** Ledger accounts, statements and deletions stay tied to the documents behind them. */
import { describe, expect, it, vi } from "vitest";

import { db } from "../server/db";
import { applySubsequentReceipt } from "../server/services/factory/rawStockOffload/subsequentReceipt";
import { factoryContainers } from "@shared/schema";
import { eq } from "drizzle-orm";
import {
  getLedgerAccountByName,
  getOrCreateLedgerAccount,
  updateLedgerAccount,
} from "../server/storage/accounting/ledger-accounts";
import { toMoney } from "../server/lib/money";
import { rowInserter } from "./helpers/insertRow";
import { whileFailing } from "./helpers/money99aRoute";
import { ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("finding or creating a ledger account", () => {
  const wanted = (w: FactoryWorld, over: { code?: string; name?: string } = {}) => ({
    companyId: w.companyId,
    code: "FREIGHT-IN",
    name: "Freight inward",
    accountType: "Expense" as const,
    ...over,
  });

  /** Another request stores `row` between our lookup and our insert, so our insert is refused. */
  async function beaten(w: FactoryWorld, row: Row) {
    const send = w.client.query.bind(w.client);
    let stored = 0;
    const spy = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
      const text = String(typeof args[0] === "string" ? args[0] : Reflect.get(Object(args[0]), "text"));
      if (stored || !text.startsWith('insert into "ledger_accounts"')) return Reflect.apply(send, w.client, args);
      stored = -1;
      return ledgerOf(w, String(row.code), "Expense", row).then((id) => {
        stored = id;
        throw new Error("duplicate key value violates unique constraint");
      });
    });
    try {
      const account = await getOrCreateLedgerAccount(wanted(w));
      return { account, stored };
    } finally {
      spy.mockRestore();
    }
  }

  it("uses the account another request created first, reopening it when it was deleted", async () => {
    for (const row of [
      { code: "FREIGHT-IN", name: "Freight inward" },
      { code: "FREIGHT-IN", name: "Freight inward", deleted_at: "2026-01-01", active: false },
      { code: "OTHER", name: "Freight inward", deleted_at: "2026-01-01", active: false },
    ])
      await withFactoryWorld(async (w) => {
        const { account, stored } = await beaten(w, row);
        expect(account).toMatchObject({ id: stored, deletedAt: null, active: true });
        const [{ count }] = await w.q(
          "SELECT count(*)::int AS count FROM ledger_accounts WHERE company_id = $1 AND name = 'Freight inward'",
          [w.companyId]
        );
        expect(count).toBe(1);
      });
  });

  it("reports a failed insert instead of returning no account", async () => {
    await withFactoryWorld(async (w) => {
      await expect(
        whileFailing(w, /^insert into "ledger_accounts"/, () => getOrCreateLedgerAccount(wanted(w)))
      ).rejects.toThrow();
      expect(await getLedgerAccountByName("Freight inward", w.companyId)).toBeUndefined();
    });
  });

  it("finds an account by its name and saves a change to it alone", async () => {
    await withFactoryWorld(async (w) => {
      const id = await ledgerOf(w, "FREIGHT-IN", "Expense", { name: "Freight inward" });
      const other = await ledgerOf(w, "RENT", "Expense");
      expect(await getLedgerAccountByName("Freight inward", w.companyId)).toMatchObject({ id });
      expect(await updateLedgerAccount({ id, name: "Freight in" })).toMatchObject({ id, name: "Freight in" });
      expect(await w.q("SELECT name FROM ledger_accounts WHERE id = $1", [other])).toEqual([{ name: "RENT" }]);
    });
  });
});

it("a deleted rent voucher gives the month's rent back as unpaid", async () => {
  await withFactoryWorld(
    async (w) => {
      const insert = rowInserter(w.one);
      const cash = await ledgerOf(w, "TILL", "Cash");
      const rent = await ledgerOf(w, "RENTAL", "Income");
      const voucherId = await voucherOf(w, [
        [cash, "60", "0"],
        [rent, "0", "60"],
      ]);
      const unit = await insert("property_units", {
        company_id: w.companyId,
        location_group: "A",
        unit_number: "1",
        unit_type: "SHOP",
      });
      const contract = await insert("property_contracts", {
        company_id: w.companyId,
        unit_id: unit,
        tenant_name: "Tenant",
        start_date: "2026-01-01",
      });
      const month = { company_id: w.companyId, contract_id: contract, unit_id: unit };
      const row = await insert("property_monthly_ledger", {
        ...month,
        year: 2026,
        month: 6,
        expected_amount: "100",
        paid_amount: "90",
      });
      const payment = { ...month, for_year: 2026, for_month: 6, payment_date: "2026-06-15", voucher_id: voucherId };
      await insert("property_payments", { ...payment, amount: "60", ledger_row_id: row });
      await insert("property_payments", { ...payment, amount: "5" });
      expect((await w.agent.delete(`/api/vouchers/${voucherId}`)).status).toBe(200);
      expect(await w.q("SELECT paid_amount::float8 AS paid FROM property_monthly_ledger WHERE id = $1", [row])).toEqual(
        [{ paid: 30 }]
      );
      expect(await w.q("SELECT id FROM property_payments WHERE voucher_id = $1", [voucherId])).toEqual([]);
    },
    { companyType: "properties" }
  );
});

it("a supplier ledger line links the container its description names", async () => {
  await withFactoryWorld(
    async (w) => {
      const insert = rowInserter(w.one);
      const supplier = await insert("suppliers", {
        company_id: w.companyId,
        legal_name: `${w.tag}S`,
        email: `${w.tag}@x.test`,
        code: `${w.tag}S`,
      });
      const container = await insert("containers", {
        company_id: w.companyId,
        supplier_id: supplier,
        container_number: "HASU5142160",
        import_date: "2026-06-01",
      });
      const purchases = await ledgerOf(w, "PURCH", "Expense");
      const payable = await ledgerOf(w, "OWED", "Liability");
      const bill = (narration: string, date: string) =>
        voucherOf(
          w,
          [
            [purchases, "10", "0", { narration }],
            [payable, "0", "10", { ledger_account_id: null, supplier_id: supplier, narration }],
          ],
          { description: narration, voucher_date: date }
        );
      await bill("Goods HASU5142160", "2026-06-10");
      await bill("Goods MSKU0000001", "2026-06-11");
      const res = await w.agent.get(`/api/suppliers/${supplier}/unified-ledger?companyId=${w.companyId}`);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const links = (Array.isArray(res.body) ? res.body : res.body.transactions).filter((t: Row) => t.containerNumber);
      expect(links.map((t: Row) => [t.containerNumber, t.containerId])).toEqual([
        ["HASU5142160", container],
        ["MSKU0000001", null],
      ]);
    },
    { companyType: "erp" }
  );
});

it("a later receipt feeds the chosen mix batch at the supplier's locked cost", async () => {
  await withFactoryWorld(async (w) => {
    const insert = rowInserter(w.one);
    const supplier = await insert("factory_suppliers", {
      company_id: w.companyId,
      name: `${w.tag}S`,
      current_raw_material_cost_per_kg_usd: "1.5",
    });
    const containerId = await insert("factory_containers", {
      supplier_id: supplier,
      company_id: w.companyId,
      container_number: `${w.tag}CN`,
      status: "PARTIAL",
      declared_kg: "1000",
      actual_received_kg: "400",
    });
    await insert("factory_raw_stock", {
      company_id: w.companyId,
      container_id: containerId,
      quantity_kg: "1000",
      received_kg: "400",
      cost_per_kg: "2",
      cost_per_kg_usd: "2",
    });
    const mix = await insert("factory_mix_batches", { company_id: w.companyId, batch_code: `${w.tag}M`, name: "Mix" });
    await db.transaction(async (tx) => {
      const [container] = await tx.select().from(factoryContainers).where(eq(factoryContainers.id, containerId));
      await applySubsequentReceipt({
        tx,
        companyId: w.companyId,
        containerId,
        container,
        currencyCode: "USD",
        fxRate: 1,
        offloadDate: "2026-06-20",
        declaredKg: "1000",
        dReceivedKg: toMoney("100"),
        mixBatchAllocationsArr: [
          { mixBatchId: String(mix), weightKg: "30.5" },
          { mixBatchId: String(mix), weightKg: "0" },
        ],
        userId: w.userId,
      });
    });
    expect(
      await w.q(
        `SELECT source_type, weight_kg::float8 AS kg, cost_per_kg::float8 AS rate, total_cost::float8 AS cost
           FROM factory_mix_batch_sources WHERE container_id = $1`,
        [containerId]
      )
    ).toEqual([{ source_type: "SUPPLIER_FIFO", kg: 30.5, rate: 1.5, cost: 45.75 }]);
    expect(
      await w.q("SELECT received_kg::float8 AS kg FROM factory_raw_stock WHERE container_id = $1", [containerId])
    ).toEqual([{ kg: 500 }]);
  });
});

it("a partner's statement brings earlier supplier evidence forward and lists the period oldest first", async () => {
  await withFactoryWorld(
    async (w) => {
      const supplier = await rowInserter(w.one)("suppliers", {
        company_id: w.companyId,
        legal_name: `${w.tag}S`,
        email: `${w.tag}@x.test`,
        code: `${w.tag}S`,
      });
      const purchases = await ledgerOf(w, "PURCH", "Expense");
      const payable = await ledgerOf(w, "OWED", "Liability");
      const bill = (date: string, amount: string) =>
        voucherOf(
          w,
          [
            [purchases, amount, "0"],
            [payable, "0", amount, { supplier_id: supplier }],
          ],
          { voucher_date: date }
        );
      await bill("2026-05-20", "40");
      await bill("2026-06-20", "7");
      await bill("2026-06-10", "3");
      const res = await w.agent.get(
        `/api/suppliers/${supplier}/unified-ledger?companyId=${w.companyId}&startDate=2026-06-01`
      );
      expect(res.body.map((t: Row) => [t.type, t.credit, t.balance])).toEqual([
        ["opening", 0, 40],
        ["voucher", 3, 43],
        ["voucher", 7, 50],
      ]);
    },
    { companyType: "supplier_partner" }
  );
});
