/**
 * Guards around purchase containers and orders: creating a container, editing
 * an order while its container is locked, freight a parent company pays, and
 * plain failures while the database is unavailable. Everything is rolled back.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../server/db";
import { findOrCreateLedger as findOrCreatePayrollLedger } from "../server/services/payroll/_payrollAccountingHelper";
import {
  getContainerChargeCandidates,
  getSourceContainerLines,
} from "../server/services/sp/migration-rehearsal/spMigrationRehearsalCharges";
import { storage } from "../server/storage";
import { committedHistoricalTrade, signInOwner } from "./helpers/committedHistoricalTrade";
import { stopDatabase } from "./helpers/databaseOutage";
import { containerWorld, tenBales, type ContainerWorld } from "./helpers/money99CContainer";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { withRolledBackPool } from "./helpers/routedPoolClient";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const erp = (work: (w: FactoryWorld, c: ContainerWorld) => Promise<void>) =>
  withFactoryWorld(async (w) => work(w, await containerWorld(w)), { companyType: "erp" });

/** Makes a second company the parent of this one, with the signed-in user as a member. */
async function parentCompany(w: FactoryWorld, c: ContainerWorld) {
  const parent = await c.insert("companies", { code: `${w.tag}PAR`, name: "Parent", company_type: "erp" });
  await w.q("INSERT INTO user_company_roles(user_id, company_id, role) VALUES($1,$2,'Admin')", [w.userId, parent]);
  await w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [parent, w.companyId]);
  await storage.setParentCompanyId(parent);
  return parent;
}

describe("a new purchase container", () => {
  const body = (w: FactoryWorld, over: Record<string, unknown> = {}) => ({
    containerNumber: `${w.tag}NEW`,
    importDate: "2026-04-01",
    status: "OTW",
    ...over,
  });

  it("with a manual cost posts the goods to its supplier, and needs one", () =>
    erp(async (w, c) => {
      const cost = { itemName: "Rags", ratePerKg: "2", totalKg: "100" };
      const refused = await w.agent.post("/api/containers").send(body(w, cost));
      expect(refused.status, refused.text).toBe(400);
      expect(await w.q("SELECT id FROM containers WHERE company_id=$1", [w.companyId])).toEqual([]);
      const made = await w.agent.post("/api/containers").send(body(w, { ...cost, supplierId: c.supplier }));
      expect(made.status, made.text).toBe(201);
      const legs = await w.q(
        `SELECT e.ledger_account_id AS account, e.supplier_id AS supplier, e.debit_amount::float8 AS debit,
                e.credit_amount::float8 AS credit
           FROM voucher_entries e JOIN vouchers v ON v.id = e.voucher_id WHERE v.company_id=$1 ORDER BY debit DESC`,
        [w.companyId]
      );
      expect(legs).toEqual([
        { account: c.purchases, supplier: null, debit: 200, credit: 0 },
        { account: null, supplier: c.supplier, debit: 0, credit: 200 },
      ]);
    }));

  it("cannot name a supplier of another company", () =>
    erp(async (w, c) => {
      const other = await c.insert("companies", { code: `${w.tag}O`, name: "Other", company_type: "erp" });
      const supplier = await c.insert("suppliers", {
        company_id: other,
        code: `${w.tag}X`,
        legal_name: "Theirs",
        email: "x@example.test",
      });
      const res = await w.agent.post("/api/containers").send(body(w, { supplierId: supplier }));
      expect(res.status, res.text).toBe(403);
      expect(res.body.message).toBe("Access denied: Supplier belongs to a different company");
      expect(await w.q("SELECT id FROM containers WHERE company_id=$1", [w.companyId])).toEqual([]);
    }));
});

describe("editing an order", () => {
  it("needs a real order number, and is saved even when the container lock is lost at the end", () =>
    erp(async (w, c) => {
      const { poId } = await tenBales(c);
      const invalid = await w.agent.patch("/api/purchase-orders/abc").send({ freight: "5" });
      expect(invalid.status, invalid.text).toBe(400);
      const answer = w.client.query.bind(w.client);
      const lost = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
        const text = typeof args[0] === "string" ? args[0] : "";
        if (text.includes("pg_advisory_unlock")) return Promise.reject(new Error("connection lost"));
        return Reflect.apply(answer, w.client, args);
      });
      const saved = await w.agent.patch(`/api/purchase-orders/${poId}`).send({ freight: "5" });
      lost.mockRestore();
      expect(saved.status, saved.text).toBe(200);
      expect(await w.q("SELECT freight::float8 AS freight FROM purchase_orders WHERE id=$1", [poId])).toEqual([
        { freight: 5 },
      ]);
    }));

  it("is not saved when the parent company has no journal for the container", () =>
    erp(async (w, c) => {
      await parentCompany(w, c);
      const { poId } = await tenBales(c);
      const url = `/api/purchase-orders/${poId}`;
      const edited = await w.agent.patch(url).send({ freight: "5", poNumber: `${w.tag}REN` });
      expect(edited.status, edited.text).toBe(409);
      expect(edited.body.message).toContain("Parent intercompany journal missing");
      expect(await w.q("SELECT id FROM purchase_orders WHERE id=$1 AND po_number=$2", [poId, `${w.tag}REN`])).toEqual(
        []
      );
      const synced = await w.agent.post(`${url}/sync-parent-voucher`).send({});
      expect(synced.status, synced.text).toBe(409);
      expect(synced.body).toMatchObject({ found: false, updated: false });
      expect(synced.body.message).toContain(`${w.tag}CNT`);
      await storage.setParentCompanyId(w.companyId);
    }));
});

describe("accounts offered for freight the parent pays", () => {
  it("are the purchasing company's own, and none for a company that buys through it", () =>
    withRolledBackPool(async (client) => {
      const t = await committedHistoricalTrade(client, "direct-git");
      await storage.setParentCompanyId(t.seed.properties);
      const { agent, switchTo } = await signInOwner(t.w, t.seed.erp);
      const read = async () => {
        const res = await agent.get("/api/purchase-orders/parent-freight-accounts");
        expect(res.status, res.text).toBe(200);
        return res.body.map((account: { id: number }) => account.id);
      };
      expect(await read()).toEqual([]);
      await switchTo(t.seed.properties);
      expect(await read()).toContain(t.w.accounts.sourceReceivableAccountId);
      const separate = await t.w.company("S", "erp");
      await t.w.q("INSERT INTO user_company_roles(user_id, company_id, role) VALUES($1,$2,'Owner')", [
        t.w.userId,
        separate,
      ]);
      await switchTo(separate);
      expect(await read()).toEqual([]);
      const stranger = await t.w.company("X", "erp");
      await t.w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [stranger, separate]);
      const refused = await agent.get("/api/purchase-orders/parent-freight-accounts");
      expect(refused.status, refused.text).toBe(403);
    }));
});

describe("a payroll account needed by two people at once", () => {
  it("takes the next free number when its number was just used", () =>
    erp(async (w) => {
      const insert = vi.spyOn(db, "insert").mockImplementationOnce(() => {
        throw Object.assign(new Error("duplicate key"), { code: "23505" });
      });
      const made = await findOrCreatePayrollLedger(w.companyId, "Salaries Payable", "Liability", {}, db);
      expect(insert).toHaveBeenCalledTimes(2);
      const again = await findOrCreatePayrollLedger(w.companyId, "Salaries Payable", "Liability", {}, db);
      expect(again.id).toBe(made.id);
      expect(
        await w.q("SELECT id FROM ledger_accounts WHERE company_id=$1 AND name='Salaries Payable'", [w.companyId])
      ).toEqual([{ id: made.id }]);
    }));
});

describe("charges and lines of a received container in a migration rehearsal", () => {
  it("come from the receipt when there is no order, and from the order when there is", () =>
    erp(async (w, c) => {
      const { containerId, poId } = await tenBales(c);
      await c.offload(containerId, { duties: "100", transportFees: "20", officeCharges: "5", transferCharges: "3" });
      const charges = await getContainerChargeCandidates({ id: containerId }, null);
      const amounts = Object.fromEntries(charges.map((charge) => [charge.chargeType, charge.amountUsd]));
      expect(amounts).toMatchObject({ Duties: 100, "Office Charges": 5, "Transfer Charges": 3, "Transport Fees": 20 });
      const ordered = await getSourceContainerLines({ id: containerId }, { id: poId });
      expect(ordered.source).toBe("purchase_order");
      expect(ordered.rows).toHaveLength(1);
      const received = await getSourceContainerLines({ id: containerId }, null);
      expect(received.source).toBe("offload_items");
      expect(received.rows).toHaveLength(1);
      expect(Number(received.rows[0].quantity)).toBe(10);
    }));
});

describe("while the database does not answer", () => {
  it.each([
    ["loading amounts", "get", "/api/factory/daybook/loading-amounts?orderIds=1"],
    ["container currency repair", "post", "/api/factory/admin/fix-other-charges-currency"],
    ["loading summary", "get", "/api/suppliers/1/containers/1/verification-summary-export.xlsx?proformaId=1"],
  ] as const)("%s reports a failure instead of an empty answer", (_name, method, url) =>
    withFactoryWorld(async (w) => {
      const outage = stopDatabase(w);
      const res = method === "get" ? await w.agent.get(url) : await w.agent.post(url).send({ containerIds: [1] });
      expect(outage.refused()).toBeGreaterThan(0);
      outage.restore();
      expect(res.status, res.text).toBeGreaterThanOrEqual(500);
      expect(res.body.message).toBeTruthy();
    })
  );

  it.each([
    ["events", "factory_container_tracking_events"],
    ["checks", "factory_container_tracking_checks"],
  ])("the tracking %s of a container are a failure, not an empty list", (page, table) =>
    withFactoryWorld(async (w) => {
      const container = await w.one(
        "INSERT INTO factory_containers(company_id, container_number) VALUES($1,$2) RETURNING id",
        [w.companyId, `${w.tag}T`]
      );
      await w.setRole("Developer");
      const url = `/api/factory/container-tracking/${container}/${page}`;
      const empty = await w.agent.get(url);
      expect(empty.status, empty.text).toBe(200);
      const answer = w.client.query.bind(w.client);
      const outage = vi
        .spyOn(w.client, "query")
        .mockImplementation((...args: unknown[]) =>
          JSON.stringify(args[0]).includes(table)
            ? Promise.reject(new Error("The table is not answering"))
            : Reflect.apply(answer, w.client, args)
        );
      const failed = await w.agent.get(url);
      outage.mockRestore();
      expect(failed.status, failed.text).toBe(500);
      expect(failed.body.message).toBeTruthy();
    })
  );
});
