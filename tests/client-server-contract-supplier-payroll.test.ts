/**
 * Client/server contract regressions: each test sends exactly the request the
 * client builds (through the same helper the client calls) and checks the
 * server acts on it.
 *
 *   - The supplier directory's Deactivate/Reactivate buttons POSTed to
 *     .../deactivate and .../reactivate, which the server does not serve.
 *   - Bulk worker payment keyed each line by `workerId`; the route reads
 *     `employeeId`, so every line named no worker.
 *   - The employee force-delete confirmation sent `?force=true`; the route
 *     reads `forceDelete`, so the confirmed delete answered 409 again.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { factorySupplierStatusRequest } from "../client/src/pages/factory/factory-suppliers/useFactorySuppliersModelTypes";
import { bulkPayWorkerLines, employeeForceDeleteUrl } from "../client/src/pages/payroll/payrollUtils";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

function send(w: FactoryWorld, method: string, url: string) {
  const m = method.toLowerCase() as "patch" | "delete" | "post";
  return w.agent[m](url);
}

describe("factory supplier deactivate / reactivate (client request)", () => {
  it("deactivates and reactivates through the requests the directory sends", async () => {
    await withFactoryWorld(async (w) => {
      const created = await w.agent.post("/api/factory/suppliers").send({ name: `${w.tag} Sup` });
      expect(created.status).toBe(200);
      const id = created.body.id as number;
      const active = async () =>
        (await w.q<{ is_active: boolean }>(`SELECT is_active FROM factory_suppliers WHERE id = $1`, [id]))[0].is_active;

      const off = factorySupplierStatusRequest(id, false);
      expect((await send(w, off.method, off.url)).status).toBe(200);
      expect(await active()).toBe(false);

      const on = factorySupplierStatusRequest(id, true);
      expect((await send(w, on.method, on.url)).status).toBe(200);
      expect(await active()).toBe(true);
    });
  }, 60000);
});

describe("factory linked supplier broker reassignment", () => {
  it("moves and unlinks the existing supplier without changing its opening balance or identity", async () => {
    await withFactoryWorld(async (w) => {
      const create = async (name: string, extra: Record<string, unknown> = {}) => {
        const response = await w.agent.post("/api/factory/suppliers").send({ name: `${w.tag} ${name}`, ...extra });
        expect(response.status).toBe(200);
        return response.body.id as number;
      };
      const original = await create("Original broker", { isBroker: true });
      const destination = await create("Destination broker", { isBroker: true });
      const standalone = await create("Standalone");
      const inactive = await create("Inactive broker", { isBroker: true, isActive: false });
      const supplier = await create("Linked supplier", { parentId: original, openingBalance: "25.50" });
      const read = async () =>
        (
          await w.q<{ id: number; parent_id: number | null; opening_balance: string }>(
            "SELECT id, parent_id, opening_balance FROM factory_suppliers WHERE id = $1",
            [supplier]
          )
        )[0];
      const before = await read();
      const move = (parentId: number | null) =>
        w.agent.patch(`/api/factory/suppliers/${supplier}`).send({ id: supplier, parentId, isBroker: false });

      expect((await move(supplier)).status).toBe(400);
      expect((await move(standalone)).status).toBe(400);
      expect((await move(inactive)).status).toBe(400);
      expect(await read()).toEqual(before);

      expect((await move(destination)).status).toBe(200);
      expect(await read()).toEqual({ ...before, parent_id: destination });
      expect((await move(null)).status).toBe(200);
      expect(await read()).toEqual({ ...before, parent_id: null });
    });
  }, 60000);
});

describe("POST /api/payroll/bulk-pay-workers (client payload)", () => {
  it("pays the workers the client names", async () => {
    await withFactoryWorld(async (w) => {
      const worker = (code: string) =>
        w.one(
          `INSERT INTO employees (company_id, code, first_name, last_name, join_date)
           VALUES ($1, $2::varchar, 'W', $2::text, '2026-01-01') RETURNING id`,
          [w.companyId, `${w.tag}-${code}`]
        );
      const a = await worker("A");
      const b = await worker("B");
      const cash = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2, 'Till', 'Cash') RETURNING id`,
        [w.companyId, `${w.tag}-CASH`]
      );

      const payments = bulkPayWorkerLines([{ id: a }, { id: b }], {
        [a]: { amount: "10.00" },
        [b]: { amount: "5.25" },
      });
      const res = await w.agent.post("/api/payroll/bulk-pay-workers").send({
        payments,
        paymentAccountType: "cash",
        paymentAccountId: cash,
        date: "2026-10-01",
        notes: "",
        clientRequestId: randomUUID(),
      });
      expect(res.status).toBe(200);
      expect(res.body.paymentsProcessed).toBe(2);
      expect(res.body.totalAmount).toBe("15.25");
    });
  }, 60000);

  it("refuses a line keyed by workerId instead of employeeId", async () => {
    await withFactoryWorld(async (w) => {
      const res = await w.agent.post("/api/payroll/bulk-pay-workers").send({
        payments: [{ workerId: 1, amount: "10.00" }],
        paymentAccountType: "cash",
        paymentAccountId: 1,
        date: "2026-10-01",
      });
      expect(res.status).toBe(400);
    });
  }, 60000);
});

describe("DELETE /api/employees/:id force (client URL)", () => {
  it("deletes an employee with a balance once the client confirms", async () => {
    await withFactoryWorld(async (w) => {
      const id = await w.one(
        `INSERT INTO employees (company_id, code, first_name, last_name, join_date, current_balance)
         VALUES ($1, $2, 'Owes', 'Money', '2025-01-01', '12.50') RETURNING id`,
        [w.companyId, `${w.tag}-E`]
      );
      expect((await w.agent.delete(`/api/employees/${id}`)).status).toBe(409);

      const res = await w.agent.delete(employeeForceDeleteUrl(id));
      expect(res.status).toBe(200);
      const [row] = await w.q<{ deleted_at: Date | null }>(`SELECT deleted_at FROM employees WHERE id = $1`, [id]);
      expect(row.deleted_at).not.toBeNull();
    });
  }, 60000);
});
