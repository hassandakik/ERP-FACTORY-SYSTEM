/**
 * PATCH /api/sp/containers/:id (server/routes/sp/container/registerSpContainerUpdateRoutes.ts)
 * through the real app in one rolled-back transaction per test: non
 * supplier-partner companies, missing, foreign and offloaded containers (the
 * lifecycle guard in spLifecycleGuards.ts answers those first), a
 * missing chart of accounts, the first Goods OTW voucher posted when a zero
 * container gains a total, the in-place audited edit of an existing OTW
 * voucher, header-only edits with no voucher, and a closed-period refusal that
 * leaves the container and its voucher untouched.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const BASE = "/api/sp/containers";
let seq = 0;

async function account(w: FactoryWorld, subType: string, type: string) {
  return w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [w.companyId, `${w.tag}-A${++seq}`, `${subType} ${seq}`, type, subType]
  );
}

async function spWorld(work: (w: FactoryWorld, a: { otw: number; clearing: number }) => Promise<void>, chart = true) {
  await withFactoryWorld(async (w) => {
    await w.q(`UPDATE companies SET company_type = 'supplier_partner' WHERE id = $1`, [w.companyId]);
    const a = { otw: 0, clearing: 0 };
    if (chart) {
      a.otw = await account(w, "sp_goods_otw", "Asset");
      a.clearing = await account(w, "sp_otw_clearing", "Liability");
    }
    await work(w, a);
  });
}

async function container(w: FactoryWorld, fields: { status?: string; companyId?: number } = {}) {
  return w.one(
    `INSERT INTO sp_containers (company_id, supplier_name, invoice_number, invoice_date, invoice_total_usd, status,
       container_number, notes)
     VALUES ($1, 'Acme', 'INV-1', '2026-06-01', 0, $2, 'MSKU1', 'first') RETURNING id`,
    [fields.companyId ?? w.companyId, fields.status ?? "open"]
  );
}

interface ContainerRow {
  supplier_name: string;
  invoice_number: string;
  total: string;
  container_number: string | null;
  notes: string | null;
  goods_otw_voucher_id: number | null;
  discount: string | null;
}

const containerRow = async (w: FactoryWorld, id: number) =>
  (
    await w.q<ContainerRow>(
      `SELECT supplier_name, invoice_number, invoice_total_usd::numeric(14,2)::text AS total, container_number, notes,
              goods_otw_voucher_id, discount_pct::numeric(14,2)::text AS discount
         FROM sp_containers WHERE id = $1`,
      [id]
    )
  )[0];

const otwLines = (w: FactoryWorld, voucherId: number | null) =>
  w.q<{ account: number; debit: string; credit: string }>(
    `SELECT ledger_account_id AS account, debit_amount::text AS debit, credit_amount::text AS credit
       FROM voucher_entries WHERE voucher_id = $1 ORDER BY debit_amount DESC`,
    [voucherId]
  );

const voucherCount = async (w: FactoryWorld) =>
  (await w.q<{ n: number }>(`SELECT count(*)::int AS n FROM vouchers WHERE company_id = $1`, [w.companyId]))[0].n;

describe("PATCH SP container refusals", () => {
  it("refuses a company that is not a supplier partner", () =>
    withFactoryWorld(async (w) => {
      const res = await w.agent.patch(`${BASE}/1`).send({ notes: "x" });
      expect([res.status, res.body.message]).toEqual([403, "Not a supplier_partner company"]);
    }));

  it("returns 404 for missing or foreign containers and 409 for one that is no longer open", () =>
    spWorld(async (w) => {
      const other = await w.one(
        `INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'supplier_partner') RETURNING id`,
        [`${w.tag}O`]
      );
      const foreign = await container(w, { companyId: other });
      const offloaded = await container(w, { status: "offloaded" });
      expect((await w.agent.patch(`${BASE}/2147483000`).send({ notes: "x" })).status).toBe(404);
      expect((await w.agent.patch(`${BASE}/${foreign}`).send({ notes: "x" })).status).toBe(404);
      const res = await w.agent.patch(`${BASE}/${offloaded}`).send({ notes: "x" });
      expect([res.status, res.body.code]).toEqual([409, "SP_CONTAINER_NOT_EDITABLE"]);
      expect((await containerRow(w, foreign)).notes).toBe("first");
      expect((await containerRow(w, offloaded)).notes).toBe("first");
    }));

  it("refuses when the SP chart of accounts is missing", () =>
    spWorld(async (w) => {
      const id = await container(w);
      const res = await w.agent.patch(`${BASE}/${id}`).send({ invoiceTotalUsd: "500" });
      expect([res.status, res.body.message]).toEqual([400, "Chart of accounts not set up"]);
      expect((await containerRow(w, id)).total).toBe("0.00");
    }, false));
});

describe("PATCH SP container edits", () => {
  it("edits header fields without posting while the total stays zero", () =>
    spWorld(async (w) => {
      const id = await container(w);
      const res = await w.agent.patch(`${BASE}/${id}`).send({ containerNumber: "", notes: "", discountPct: "2.5" });
      expect(res.status).toBe(200);
      expect(await containerRow(w, id)).toMatchObject({
        container_number: null,
        notes: null,
        discount: "2.50",
        total: "0.00",
        goods_otw_voucher_id: null,
      });
      expect(await voucherCount(w)).toBe(0);
    }));

  it("posts the first Goods OTW voucher, then edits that voucher in place on the next change", () =>
    spWorld(async (w, a) => {
      const id = await container(w);
      const first = await w.agent.patch(`${BASE}/${id}`).send({ invoiceTotalUsd: "500" });
      expect(first.status).toBe(200);
      const { goods_otw_voucher_id: voucherId } = await containerRow(w, id);
      expect(voucherId).toEqual(expect.any(Number));
      expect(await otwLines(w, voucherId)).toEqual([
        { account: a.otw, debit: "500.00", credit: "0.00" },
        { account: a.clearing, debit: "0.00", credit: "500.00" },
      ]);

      const second = await w.agent
        .patch(`${BASE}/${id}`)
        .send({ invoiceTotalUsd: "750.255", supplierName: "Beta", invoiceNumber: "INV-2" });
      expect(second.status).toBe(200);
      expect(await containerRow(w, id)).toMatchObject({
        supplier_name: "Beta",
        invoice_number: "INV-2",
        total: "750.26",
        goods_otw_voucher_id: voucherId,
        container_number: "MSKU1",
        notes: "first",
      });
      expect(await voucherCount(w)).toBe(1);
      expect(await otwLines(w, voucherId)).toEqual([
        { account: a.otw, debit: "750.26", credit: "0.00" },
        { account: a.clearing, debit: "0.00", credit: "750.26" },
      ]);
      const [header] = await w.q(`SELECT description, total_amount::text AS total FROM vouchers WHERE id = $1`, [
        voucherId,
      ]);
      expect(header).toEqual({ description: "Goods OTW: Beta — Invoice INV-2", total: "750.26" });
    }));

  it("refuses to edit an OTW voucher in a closed period and leaves everything unchanged", () =>
    spWorld(async (w, a) => {
      const id = await container(w);
      expect((await w.agent.patch(`${BASE}/${id}`).send({ invoiceTotalUsd: "500" })).status).toBe(200);
      const { goods_otw_voucher_id: voucherId } = await containerRow(w, id);
      const retained = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type, active) VALUES ($1, $2, 'RE', 'Equity', true)
         RETURNING id`,
        [w.companyId, `${w.tag}RE`]
      );
      await w.q(
        `INSERT INTO fiscal_period_closures (company_id, period_start_date, period_end_date, closed_by_user_id,
           closing_voucher_id, net_income, total_income, total_expense, retained_earnings_account_id)
         VALUES ($1, '2026-01-01', '2026-06-30', $2, $3, 0, 0, 0, $4)`,
        [w.companyId, w.userId, voucherId, retained]
      );
      const res = await w.agent.patch(`${BASE}/${id}`).send({ invoiceTotalUsd: "900", supplierName: "Late" });
      expect(res.status, JSON.stringify(res.body)).toBe(409);
      expect(await containerRow(w, id)).toMatchObject({ supplier_name: "Acme", total: "500.00" });
      expect(await otwLines(w, voucherId)).toEqual([
        { account: a.otw, debit: "500.00", credit: "0.00" },
        { account: a.clearing, debit: "0.00", credit: "500.00" },
      ]);
    }));
});
