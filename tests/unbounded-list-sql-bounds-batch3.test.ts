/**
 * Third batch of formerly unbounded lists, same contract as
 * unbounded-list-sql-bounds.test.ts: the plain array is unchanged under the
 * ceiling, cut with X-Has-More over it, and paged on request, against the real
 * database in rolled-back transactions.
 */
import { afterEach, describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

afterEach(() => {
  delete process.env.API_LEGACY_LIST_CEILING;
});

type Row = Record<string, unknown> & { id: number };

/** The list answers `ids` in that order whole, cut at a ceiling, and page by page. */
async function expectBounded(w: FactoryWorld, path: string, ids: number[], idOf = (row: Row) => row.id) {
  const idsOf = (rows: Row[]) => rows.map((row) => Number(idOf(row)));
  const whole = await w.agent.get(path).expect(200);
  expect(idsOf(whole.body), path).toEqual(ids);
  expect(whole.headers["x-has-more"], path).toBe("false");

  process.env.API_LEGACY_LIST_CEILING = "2";
  const cut = await w.agent.get(path).expect(200);
  delete process.env.API_LEGACY_LIST_CEILING;
  expect(cut.body, path).toEqual((whole.body as Row[]).slice(0, 2));
  expect(cut.headers["x-has-more"], path).toBe("true");

  const page = await w.agent.get(path).query({ limit: 2, offset: 2 }).expect(200);
  expect(page.body, path).toMatchObject({ total: ids.length, page: 2, limit: 2, hasMore: ids.length > 4 });
  expect(page.body.items, path).toEqual((whole.body as Row[]).slice(2, 4));
}

/** A list its screen adds up: never cut for a caller that sends no paging parameter, still paged on request. */
async function expectNeverCut(w: FactoryWorld, path: string, ids: number[]) {
  process.env.API_LEGACY_LIST_CEILING = "2";
  const whole = await w.agent.get(path).expect(200);
  delete process.env.API_LEGACY_LIST_CEILING;
  expect(
    (whole.body as Row[]).map((row) => Number(row.id)),
    path
  ).toEqual(ids);
  expect(whole.headers["x-has-more"], path).toBe("false");

  const page = await w.agent.get(path).query({ limit: 2, offset: 2 }).expect(200);
  expect(page.body, path).toMatchObject({ total: ids.length, page: 2, limit: 2, hasMore: ids.length > 4 });
  expect(page.body.items, path).toEqual((whole.body as Row[]).slice(2, 4));
}

const THREE = [0, 1, 2];

/** Three rows, one a day, listed newest first; the last two share a date and fall back to the id. */
const day = (n: number) => ["2026-03-01", "2026-03-02", "2026-03-02"][n];
const newestFirst = (ids: number[]) => [...ids].reverse();

async function insertEach(work: (n: number) => Promise<number>) {
  const ids: number[] = [];
  for (const n of THREE) ids.push(await work(n));
  return ids;
}

describe("worker pay lists", () => {
  it("pages advances, repayments, deductions and payrolls", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const worker = await insert("factory_workers", {
        company_id: w.companyId,
        employee_code: `${w.tag}W`,
        full_name: "Ada",
      });
      const advances = await insertEach((n) =>
        insert("factory_worker_advances", {
          company_id: w.companyId,
          worker_id: worker,
          amount: "10",
          remaining_balance: "10",
          advance_date: day(n),
        })
      );
      const repayments = await insertEach((n) =>
        insert("factory_advance_repayments", {
          company_id: w.companyId,
          advance_id: advances[0],
          worker_id: worker,
          amount: "1",
          repayment_date: day(n),
        })
      );
      const deductions = await insertEach((n) =>
        insert("factory_worker_deductions", {
          company_id: w.companyId,
          worker_id: worker,
          amount: "1",
          deduction_date: day(n),
          created_at: `${day(n)} 08:00`,
        })
      );
      const payrolls = await insertEach((n) =>
        insert("factory_payrolls", {
          company_id: w.companyId,
          worker_id: worker,
          period_start: day(n),
          period_end: day(n),
          status: "PAID",
          base_salary: "5",
          net_salary: "5",
        })
      );
      await expectNeverCut(w, "/api/factory/advances", newestFirst(advances));
      await expectBounded(w, `/api/factory/workers/${worker}/advances`, newestFirst(advances));
      await expectBounded(w, `/api/factory/advances/${advances[0]}/repayments`, newestFirst(repayments));
      await expectBounded(w, `/api/factory/workers/${worker}/deductions`, newestFirst(deductions));
      await expectNeverCut(w, "/api/factory/payrolls", newestFirst(payrolls));
      await expectBounded(w, `/api/factory/workers/${worker}/payrolls`, newestFirst(payrolls));
      await expectBounded(w, `/api/factory/payroll?companyId=${w.companyId}&status=PAID`, newestFirst(payrolls));
      const named = await w.agent.get("/api/factory/advances").query({ limit: 1 }).expect(200);
      expect(named.body.items[0]).toMatchObject({ workerName: "Ada" });
    }));

  it("pages office staff advances, repayments, bonuses and deductions, counting only what the filter keeps", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const employee = (code: string) =>
        insert("employees", {
          company_id: w.companyId,
          code: `${w.tag}${code}`,
          first_name: code,
          last_name: "Clerk",
          join_date: "2026-01-01",
        });
      const [clerk, other] = [await employee("A"), await employee("B")];
      const advanceOf = (employeeId: number, date: string) =>
        insert("employee_advances", {
          company_id: w.companyId,
          employee_id: employeeId,
          amount: "10",
          remaining_balance: "10",
          advance_date: date,
        });
      const advances = await insertEach((n) => advanceOf(clerk, day(n)));
      const othersAdvance = await advanceOf(other, "2026-01-01");
      const repayments = await insertEach((n) =>
        insert("employee_advance_repayments", {
          company_id: w.companyId,
          advance_id: advances[0],
          employee_id: clerk,
          amount: "1",
          repayment_date: day(n),
        })
      );
      const bonuses = await insertEach((n) =>
        insert("employee_bonuses", { company_id: w.companyId, employee_id: clerk, amount: "1", bonus_date: day(n) })
      );
      await insert("employee_bonuses", {
        company_id: w.companyId,
        employee_id: other,
        amount: "1",
        bonus_date: "2026-04-01",
      });
      await expectNeverCut(w, "/api/factory/employee-advances", [...newestFirst(advances), othersAdvance]);
      await expectNeverCut(w, `/api/factory/employee-advances?employeeId=${clerk}&status=open`, newestFirst(advances));
      await expectBounded(w, "/api/factory/employee-advance-repayments", newestFirst(repayments));
      await expectNeverCut(w, `/api/factory/employee-bonuses?employeeId=${clerk}`, newestFirst(bonuses));
    }));

  it("pages payroll runs and salary advance deductions", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const runs = await insertEach((n) =>
          insert("erp_payroll_runs", {
            company_id: w.companyId,
            status: "DRAFT",
            date: day(n),
            created_at: `${day(n)}T08:00:00.000Z`,
          })
        );
        const employee = await insert("employees", {
          company_id: w.companyId,
          code: `${w.tag}E`,
          first_name: "Eve",
          last_name: "Clerk",
          join_date: "2026-01-01",
        });
        const advance = await insert("salary_advances", {
          company_id: w.companyId,
          employee_id: employee,
          amount: "30",
          remaining_balance: "30",
          advance_date: "2026-01-01",
        });
        const deductions = await insertEach((n) =>
          insert("salary_advance_deductions", {
            salary_advance_id: advance,
            payroll_month: "2026-03",
            deduction_amount: "1",
            created_at: `${day(n)} 08:00`,
          })
        );
        await expectBounded(w, "/api/payroll/runs", newestFirst(runs));
        await expectBounded(w, "/api/salary-advance-deductions", newestFirst(deductions));
        const page = await w.agent.get("/api/salary-advance-deductions").query({ limit: 1 }).expect(200);
        expect(page.body.items[0]).toMatchObject({ workerName: "Eve Clerk", advanceRemaining: "30.00" });
      },
      { companyType: "erp" }
    ));
});

describe("factory record lists", () => {
  it("pages containers, their duty log, supplier payments and mix history", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const supplier = await insert("factory_suppliers", { company_id: w.companyId, name: "Rag Mill" });
      const containers = await insertEach((n) =>
        insert("factory_containers", {
          company_id: w.companyId,
          supplier_id: supplier,
          container_number: `${w.tag}C${n}`,
          status: "PENDING",
          created_at: `${day(n)} 08:00`,
        })
      );
      await insert("factory_containers", {
        company_id: w.companyId,
        container_number: `${w.tag}GONE`,
        deleted_at: "2026-03-05",
      });
      const received = await insert("factory_containers", {
        company_id: w.companyId,
        container_number: `${w.tag}OLD`,
        status: "RECEIVED",
        created_at: "2026-01-01",
      });
      const logs = await insertEach((n) =>
        insert("factory_duty_audit_log", {
          company_id: w.companyId,
          container_id: containers[0],
          created_at: `${day(n)} 08:00`,
        })
      );
      const payments = await insertEach((n) =>
        insert("factory_supplier_payments", {
          company_id: w.companyId,
          supplier_id: supplier,
          amount: "1",
          amount_usd: "1",
          date: day(n),
        })
      );
      const batches = await insertEach((n) =>
        insert("factory_mix_batches", {
          company_id: w.companyId,
          batch_code: `${w.tag}M${n}`,
          batch_number: 900 + n,
          name: `Mix ${n}`,
          created_at: `${day(n)} 08:00`,
        })
      );
      for (const batch of batches) {
        await insert("factory_mix_batch_sources", { mix_batch_id: batch, supplier_id: supplier, weight_kg: "5" });
      }
      await expectBounded(w, "/api/factory/containers", [...newestFirst(containers), received]);
      await expectBounded(w, "/api/factory/containers?activeOnly=true", newestFirst(containers));
      await expectBounded(w, `/api/factory/containers/${containers[0]}/duty-audit-log`, newestFirst(logs));
      await expectBounded(w, `/api/factory/supplier-payments?supplierId=${supplier}`, newestFirst(payments));
      await expectBounded(w, `/api/factory/suppliers/${supplier}/mix-batch-history`, newestFirst(batches), (row) =>
        Number(row.batchId)
      );
    }));

  it("pages pressing batches, loads and waste dispatches with their own bales", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const product = await insert("factory_bale_products", {
        company_id: w.companyId,
        code: `${w.tag}P`,
        article_code: `${w.tag}ART`,
        name: "Mixed",
      });
      const bale = (reference: string, extra: Record<string, unknown>) =>
        insert("factory_bales", {
          company_id: w.companyId,
          product_id: product,
          reference_number: `${w.tag}${reference}`,
          article_code: `${w.tag}ART`,
          weight_kg: "30",
          ...extra,
        });
      const pressing = await insertEach((n) =>
        insert("factory_pressing_batches", {
          company_id: w.companyId,
          product_id: product,
          expected_count: 1,
          created_at: `${day(n)} 08:00`,
        })
      );
      const dispatches = await insertEach((n) =>
        insert("factory_bale_waste_dispatches", {
          company_id: w.companyId,
          dispatch_date: day(n),
          dispatch_number: `${w.tag}D${n}`,
        })
      );
      for (const n of THREE) {
        await bale(`P${n}`, { pressing_batch_id: pressing[n], status: "PENDING_PRESSING" });
        await bale(`W${n}`, { waste_dispatch_id: dispatches[n], status: "DISPATCHED" });
      }
      const customer = await insert("customers", {
        company_id: w.companyId,
        code: `${w.tag}CU`,
        legal_name: "Buyer",
      });
      const proforma = await insert("customer_proformas", {
        company_id: w.companyId,
        customer_id: customer,
        name: "Order",
      });
      const loads = await insertEach((n) =>
        insert("factory_v3_loads", {
          company_id: w.companyId,
          proforma_id: proforma,
          load_name: `Load ${n}`,
          expected_load_date: day(n),
          created_at: `${day(n)} 08:00`,
        })
      );
      await expectBounded(w, "/api/factory/pressing-batches", newestFirst(pressing));
      await expectBounded(w, "/api/factory/waste-dispatch/history", newestFirst(dispatches));
      await expectBounded(w, "/api/factory/v3/loads", newestFirst(loads));
      const [press, waste] = [
        await w.agent.get("/api/factory/pressing-batches").query({ limit: 1, offset: 2 }).expect(200),
        await w.agent.get("/api/factory/waste-dispatch/history").query({ limit: 1, offset: 2 }).expect(200),
      ];
      expect(press.body.items[0]).toMatchObject({ pendingCount: 1, bales: [{ referenceNumber: `${w.tag}P0` }] });
      expect(waste.body.items[0].bales).toEqual([expect.objectContaining({ referenceNumber: `${w.tag}W0` })]);
      const empty = await w.agent.get("/api/factory/waste-dispatch/history").query({ limit: 1, offset: 9 }).expect(200);
      expect(empty.body.items).toEqual([]);
    }));

  it("pages ERP pressing batches and pending bales", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const product = await insert("bale_products", { company_id: w.companyId, code: `${w.tag}B`, name: "Mixed" });
        const pressing = await insertEach((n) =>
          insert("pressing_batches", {
            company_id: w.companyId,
            product_id: product,
            created_at: `${day(n)} 08:00`,
          })
        );
        const bales = await insertEach((n) =>
          insert("production_bales", {
            company_id: w.companyId,
            product_id: product,
            pressing_batch_id: pressing[n],
            bale_code: `${w.tag}R${n}`,
            barcode_value: `${w.tag}R${n}`,
            status: "PENDING",
            created_at: `${day(n)} 08:00`,
          })
        );
        const inner = (key: string) => (row: Row) => (row[key] as Row).id;
        await expectBounded(w, "/api/pressing-batches", newestFirst(pressing), inner("batch"));
        await expectBounded(w, "/api/production-bales/pending", newestFirst(bales), inner("bale"));
      },
      { companyType: "erp" }
    ));
});

describe("small lists kept by office users", () => {
  it("pages sheets, insurance members, product photos, import rows and corrections in their own order", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company = { company_id: w.companyId };
      const sheets = await insertEach((n) => insert("factory_sheets", { ...company, name: `S${n}`, order_index: n }));
      const status = await insertEach((n) =>
        insert("status_builder_sheets", { ...company, name: `S${n}`, order_index: n })
      );
      const members = await insertEach((n) =>
        insert("insurance_members", { ...company, name: `M${n}`, amount: "1", start_date: day(n) })
      );
      const images = await insertEach((n) =>
        insert("factory_bale_product_images", {
          ...company,
          article_code: `${w.tag}ART`,
          url: `/uploads/${n}.jpg`,
          sort_order: n,
        })
      );
      const job = await insert("ai_import_jobs", { ...company, import_type: "stock", user_id: w.userId });
      const rows = await insertEach((n) =>
        insert("ai_import_rows", { job_id: job, row_number: n + 1, raw_data: "{}" })
      );
      const corrections = await insertEach((n) =>
        insert("ai_correction_memory", { ...company, memory_type: "item", raw_value: `v${n}`, created_by: w.userId })
      );
      await expectBounded(w, "/api/factory/sheets", sheets);
      await expectBounded(w, "/api/factory/status-builder/sheets", status);
      await expectBounded(w, "/api/insurance/members", members);
      await expectBounded(w, `/api/factory/bale-product-images?articleCode=${w.tag}ART`, images);
      await expectBounded(w, `/api/ai-import/jobs/${job}/rows`, rows);
      await expectBounded(w, "/api/ai-import/corrections?memoryType=item", corrections);
    }));
});

describe("order, profit-split and intercompany lists", () => {
  it("pages the bales removed from an order", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const customer = await insert("customers", { company_id: w.companyId, code: `${w.tag}CU`, legal_name: "Buyer" });
      const order = await insert("customer_orders", {
        company_id: w.companyId,
        customer_id: customer,
        order_date: "2026-03-01",
      });
      const removals = await insertEach((n) =>
        insert("customer_order_bale_removals", {
          order_id: order,
          bale_id: 1,
          reference_number: `${w.tag}R${n}`,
          removed_at: `${day(n)} 08:00`,
        })
      );
      await expectBounded(w, `/api/factory/customer-orders/${order}/bale-removals`, newestFirst(removals));
    }));

  it("pages profit splits", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const splits = await insertEach((n) =>
          insert("sp_profit_splits", { company_id: w.companyId, period_month: `2026-0${n + 1}` })
        );
        await expectBounded(w, "/api/sp/profit-splits", newestFirst(splits));
      },
      { companyType: "supplier_partner" }
    ));

  it("pages the payment requests a recipient may answer, with company names", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        const cash = await insert("ledger_accounts", {
          company_id: w.companyId,
          code: `${w.tag}1`,
          name: "Till",
          account_type: "Asset",
        });
        expect((await w.agent.get("/api/intercompany-requests").expect(200)).body).toEqual([]);
        const link = await insert("intercompany_account_links", {
          source_company_id: w.companyId,
          source_ledger_account_id: cash,
          dest_company_id: w.companyId,
          dest_ledger_account_id: cash,
        });
        await insert("intercompany_link_recipients", { link_id: link, user_id: w.userId });
        const requests = await insertEach(async (n) => {
          const voucher = await insert("vouchers", {
            company_id: w.companyId,
            voucher_number: `${w.tag}-${n}`,
            voucher_type: "Payment",
            voucher_date: day(n),
            total_amount: "1",
          });
          return insert("intercompany_payment_requests", {
            link_id: link,
            from_company_id: w.companyId,
            from_voucher_id: voucher,
            from_voucher_number: `${w.tag}-${n}`,
            from_voucher_date: day(n),
            amount: "1",
            status: "pending",
            created_at: `${day(n)} 08:00`,
          });
        });
        await expectBounded(w, "/api/intercompany-requests?status=pending", newestFirst(requests));
        const page = await w.agent.get("/api/intercompany-requests").query({ limit: 1 }).expect(200);
        expect(page.body.items[0]).toMatchObject({ linkDestLedgerName: "Till" });
      },
      { companyType: "erp" }
    ));
});

describe("GET /api/chat/conversations/:userId", () => {
  it("shows a conversation oldest first and drops the oldest messages, never the latest", () =>
    withFactoryWorld(async (w) => {
      const other = await w.one(`INSERT INTO users (username, password) VALUES ($1, 'x') RETURNING id::text AS id`, [
        `${w.tag}other`,
      ]);
      const path = `/api/chat/conversations/${other}`;
      expect((await w.agent.get(path).expect(200)).body).toEqual([]);
      const insert = rowInserter(w.one);
      const sent = await insertEach((n) =>
        insert("direct_messages", {
          sender_id: n % 2 ? w.userId : String(other),
          receiver_id: n % 2 ? String(other) : w.userId,
          message: `m${n}`,
          created_at: `${day(n)} 08:00`,
        })
      );
      const whole = await w.agent.get(path).expect(200);
      expect(whole.body.map((row: Row) => row.id)).toEqual(sent);
      expect(whole.headers["x-has-more"]).toBe("false");
      process.env.API_LEGACY_LIST_CEILING = "2";
      const cut = await w.agent.get(path).expect(200);
      expect(cut.body.map((row: Row) => row.message)).toEqual(["m1", "m2"]);
      expect(cut.headers["x-has-more"]).toBe("true");
    }));
});
