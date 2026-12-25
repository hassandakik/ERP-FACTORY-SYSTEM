/**
 * Lists that used to run one or more queries per row read each table once for
 * the whole list. Over HTTP on real PostgreSQL (rolled-back worlds): the
 * answer is exact, including empty, unknown and other-company rows and their
 * order, and three times the rows costs no more reads.
 */
import { describe, expect, it } from "vitest";
import { rowInserter } from "./helpers/insertRow";
import { readCost } from "./helpers/recordWorldQueries";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type Row = Record<string, unknown>;

async function otherCompany(w: FactoryWorld, type: string) {
  return w.one(`INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, $2) RETURNING id`, [
    `${w.tag}O`,
    type,
  ]);
}

describe("GET /api/pos/retail/sales and its searches", () => {
  async function retailShop(w: FactoryWorld) {
    const insert = rowInserter(w.one);
    const product = async (n: number, company = w.companyId) => {
      const id = await insert("retail_products", { company_id: company, code: `${w.tag}P${n}`, name: `Shirt ${n}` });
      return insert("retail_product_variants", {
        company_id: company,
        product_id: id,
        size: "M",
        color: "Blue",
        barcode: `${w.tag}B${n}`,
      });
    };
    const variants = [await product(1), await product(2)];
    let sales = 0;
    /** One sale a minute apart, with the given line quantities and payment amounts. */
    const sale = async (quantities: number[], payments: string[]) => {
      sales += 1;
      const id = await insert("retail_pos_sales", {
        company_id: w.companyId,
        location_id: w.locationId,
        created_by: w.userId,
        idempotency_key: `${w.tag}-${sales}`,
        total_amount: "10.50",
        created_at: new Date(Date.UTC(2026, 10, 1, 0, sales)),
      });
      const items: number[] = [];
      for (const [index, quantity] of quantities.entries())
        items.push(
          await insert("retail_pos_sale_items", {
            company_id: w.companyId,
            sale_id: id,
            variant_id: variants[index],
            quantity,
            unit_price: "5.25",
          })
        );
      for (const [index, amount] of payments.entries())
        await insert("retail_pos_payments", {
          company_id: w.companyId,
          location_id: w.locationId,
          sale_id: id,
          method: "cash",
          amount,
          created_by: w.userId,
          idempotency_key: `${w.tag}-${sales}-${index}`,
        });
      return { id, items };
    };
    return { insert, sale, variants };
  }

  it("lists each sale with its own lines, payments and sack origin, newest first", () =>
    withFactoryWorld(
      async (w) => {
        const { insert, sale, variants } = await retailShop(w);
        const list = `/api/pos/retail/sales?locationId=${w.locationId}`;
        expect((await readCost(w, list)).body).toEqual([]);

        const two = await sale([2, 1], ["10.00", "0.50"]);
        const bare = await sale([], []);
        const one = await sale([3], ["10.50"]);
        await insert("retail_stock_movements", {
          company_id: w.companyId,
          created_by: w.userId,
          event_key: `${w.tag}-m`,
          location_id: w.locationId,
          movement_type: "sale",
          reference_type: "retail_pos_sale",
          reference_id: String(one.id),
          quantity_before: 5,
          quantity_delta: -3,
          quantity_after: 2,
          variant_id: variants[0],
          metadata: JSON.stringify({
            saleItemId: one.items[0],
            sackAllocation: {
              format: 1,
              quantity: 3,
              ranges: [],
              legacyQuantity: 3,
              legacyCost: "3.000000",
              exactCost: "3.000000",
              bookedCost: "3.00",
              legacyBookedCost: "3.00",
            },
          }),
        });
        const foreign = await otherCompany(w, "retail");
        await insert("retail_pos_sales", {
          company_id: foreign,
          location_id: w.locationId,
          created_by: w.userId,
          idempotency_key: `${w.tag}-foreign`,
        });

        const small = await readCost<Row[]>(w, list);
        expect(small.body.map((entry) => entry.id)).toEqual([one.id, bare.id, two.id]);
        expect(small.body[0]).toMatchObject({
          customerName: "Walk-in",
          totalAmount: 10.5,
          payments: [{ method: "cash", amount: 10.5 }],
          items: [
            {
              id: one.items[0],
              name: "Shirt 1",
              quantity: 3,
              lineTotal: 15.75,
              brand: "Other / No Brand",
              sackOrigin: { sacks: [], legacyQuantity: 3 },
            },
          ],
        });
        expect(small.body[1]).toMatchObject({ items: [], payments: [] });
        const lines = small.body[2].items as Row[];
        expect(lines.map((line) => [line.id, line.name, line.quantity])).toEqual([
          [two.items[0], "Shirt 1", 2],
          [two.items[1], "Shirt 2", 1],
        ]);
        expect(lines[0]).not.toHaveProperty("sackOrigin");
        expect(lines[0]).not.toHaveProperty("saleId");
        expect((small.body[2].payments as Row[]).map((payment) => payment.amount)).toEqual([10, 0.5]);

        const search = await readCost<Row[]>(w, "/api/pos/retail/sales/search");
        expect(search.body).toEqual(small.body);
        const paged = await readCost<{ items: Row[]; total: number }>(
          w,
          "/api/pos/retail/sales/search-page?pageSize=2&page=2"
        );
        expect(paged.body).toMatchObject({ total: 3, items: [small.body[2]] });

        for (let n = 0; n < 6; n += 1) await sale([1, 1], ["10.50"]);
        const grown = await readCost<Row[]>(w, list);
        expect(grown.body).toHaveLength(9);
        expect(grown.body.slice(6)).toEqual(small.body);
        expect(grown.reads).toBeLessThanOrEqual(small.reads);
        expect((await readCost(w, "/api/pos/retail/sales/search")).reads).toBeLessThanOrEqual(search.reads);
      },
      { companyType: "retail" }
    ));
});

describe("GET /api/payroll/runs", () => {
  it("lists every run with its own items, and a corrected run with its corrected and original items", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        expect((await readCost(w, "/api/payroll/runs")).body).toEqual([]);
        const employee = async (n: number) =>
          insert("employees", {
            company_id: w.companyId,
            code: `${w.tag}E${n}`,
            first_name: "Emp",
            last_name: String(n),
            join_date: "2026-01-01",
          });
        const employees = [await employee(1), await employee(2)];
        let runs = 0;
        const run = async (netPays: string[], status = "DRAFT", companyId = w.companyId) => {
          runs += 1;
          const createdAt = `2026-02-01T00:00:${String(runs).padStart(2, "0")}.000Z`;
          const id = await insert("erp_payroll_runs", {
            company_id: companyId,
            created_at: createdAt,
            date: "2026-01-31",
            status,
          });
          for (const [index, net] of netPays.entries())
            await insert("erp_payroll_run_items", {
              run_id: id,
              employee_id: employees[index],
              employee_name: `Emp ${index + 1}`,
              base_salary: "100.10",
              net_pay: net,
            });
          return id;
        };
        const paid = await run(["90.10", "80.20"], "PAID");
        const empty = await run([]);
        const draft = await run(["50.00"]);
        await run(["1.00"], "DRAFT", await otherCompany(w, "erp"));
        const voucher = await insert("vouchers", {
          company_id: w.companyId,
          voucher_number: `SAL-${paid}-1`,
          voucher_type: "Payment",
          voucher_date: "2026-01-31",
          total_amount: "170.30",
        });
        const revision = (number: number, net: string) =>
          w.q(
            `INSERT INTO erp_management_source_revisions (company_id, source_kind, source_id, revision,
               original_voucher_id, correction_voucher_id, posting_date, payload, actor_id, reason)
             VALUES ($1, 'payroll', $2, $3, $4, NULL, '2026-02-02', $5, $6, $7)`,
            [
              w.companyId,
              paid,
              number,
              voucher,
              JSON.stringify({
                items: [{ employeeId: employees[0], baseSalary: "100.10", netPay: net }],
                paymentAccountId: 5,
              }),
              w.userId,
              `Fix ${number}`,
            ]
          );
        await revision(1, "70.00");
        await revision(2, "60.05");

        const small = await readCost<Row[]>(w, "/api/payroll/runs");
        expect(small.body.map((entry) => entry.id)).toEqual([draft, empty, paid]);
        expect(small.body[0]).toMatchObject({ itemCount: 1, totalNet: "50.00", totalBase: "100.10" });
        expect(small.body[0]).not.toHaveProperty("originalItems");
        expect(small.body[0].managementCorrection).toEqual({
          locked: false,
          available: false,
          revision: 0,
          paymentAccountId: null,
          history: [],
        });
        expect(small.body[1]).toMatchObject({ itemCount: 0, totalNet: "0.00", items: [] });
        expect(small.body[2]).toMatchObject({
          itemCount: 1,
          totalNet: "60.05",
          managementCorrection: {
            revision: 2,
            paymentAccountId: 5,
            history: [
              { revision: 1, voucherId: null, date: "2026-02-02", reason: "Fix 1" },
              { revision: 2, voucherId: null, date: "2026-02-02", reason: "Fix 2" },
            ],
          },
        });
        expect((small.body[2].originalItems as Row[]).map((item) => item.netPay)).toEqual(["90.10", "80.20"]);

        for (let n = 0; n < 6; n += 1) await run(["10.00"]);
        const grown = await readCost<Row[]>(w, "/api/payroll/runs");
        expect(grown.body).toHaveLength(9);
        expect(grown.body.slice(6)).toEqual(small.body);
        expect(grown.reads).toBeLessThanOrEqual(small.reads);
      },
      { companyType: "erp" }
    ));
});

describe("GET /api/worker-groups/with-members", () => {
  it("lists Worker groups by name with only their Worker employees of this company", () =>
    withFactoryWorld(
      async (w) => {
        const insert = rowInserter(w.one);
        let people = 0;
        const person = (type: string, companyId = w.companyId) => {
          people += 1;
          return insert("employees", {
            company_id: companyId,
            code: `${w.tag}W${people}`,
            first_name: "W",
            last_name: String(people),
            join_date: "2026-01-01",
            employee_type: type,
          });
        };
        const group = async (name: string, type: string, members: number[]) => {
          const id = await insert("employee_groups", { company_id: w.companyId, name, group_type: type });
          for (const member of members)
            await insert("employee_group_members", { employee_group_id: id, employee_id: member });
          return id;
        };
        const [first, second] = [await person("Worker"), await person("Worker")];
        const office = await person("Employee");
        const press = await group("Press", "Worker", [second, first]);
        const idle = await group("Idle", "Worker", []);
        await group("Office", "Employee", [office]);

        const small = await readCost<Array<Row & { members: Row[] }>>(w, "/api/worker-groups/with-members");
        expect(small.body.map((entry) => entry.id)).toEqual([idle, press]);
        expect(small.body[0].members).toEqual([]);
        expect(small.body[1].members.map((member) => member.id)).toEqual([first, second]);
        expect(small.body[1].members[0]).toMatchObject({
          employeeType: "Worker",
          companyId: w.companyId,
          lastName: "1",
        });

        const crowd = [];
        for (let n = 0; n < 6; n += 1) crowd.push(await person("Worker"));
        await group("Sorting", "Worker", crowd);
        const grown = await readCost<Array<Row & { members: Row[] }>>(w, "/api/worker-groups/with-members");
        expect(grown.body[2].members.map((member) => member.id)).toEqual(crowd);
        expect(grown.body.slice(0, 2)).toEqual(small.body);
        expect(grown.reads).toBeLessThanOrEqual(small.reads);
      },
      { companyType: "erp" }
    ));
});

describe("GET /api/chat/users", () => {
  it("counts unread messages per sender and marks who has a conversation, either way", () =>
    withFactoryWorld(async (w) => {
      const user = async (name: string) => {
        const [row] = await w.q<{ id: string }>(
          `INSERT INTO users (username, password) VALUES ($1, 'x') RETURNING id`,
          [`${w.tag}_${name}`]
        );
        return row.id;
      };
      const message = (from: string, to: string, readAt: string | null = null) =>
        w.q(`INSERT INTO direct_messages (sender_id, receiver_id, message, read_at) VALUES ($1, $2, 'hi', $3)`, [
          from,
          to,
          readAt,
        ]);
      const [writer, reader, silent] = [await user("writer"), await user("reader"), await user("silent")];
      await message(writer, w.userId);
      await message(writer, w.userId);
      await message(writer, w.userId, "2026-01-01");
      await message(w.userId, reader);
      await message(w.userId, w.userId);
      // A conversation between two other people is not this user's.
      await message(writer, silent);

      const small = await readCost<Row[]>(w, "/api/chat/users");
      const seen = (id: string) => {
        const row = small.body.find((entry) => entry.id === id);
        return [row?.unreadCount, row?.hasMessages, row?.isOnline, row?.lastSeen];
      };
      expect(seen(writer)).toEqual([2, true, false, null]);
      expect(seen(reader)).toEqual([0, true, false, null]);
      expect(seen(silent)).toEqual([0, false, false, null]);
      expect(small.body.some((entry) => entry.id === w.userId)).toBe(false);

      for (let n = 0; n < 5; n += 1) await message(await user(`more${n}`), w.userId);
      const grown = await readCost<Row[]>(w, "/api/chat/users");
      expect(grown.body).toHaveLength(small.body.length + 5);
      expect(grown.reads).toBeLessThanOrEqual(small.reads);
    }));
});
