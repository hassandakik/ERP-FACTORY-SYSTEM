/** Supplier partner rights and mappings, pressing scans, moving a proforma, adding a voucher line, transfer suggestions, open sessions and late-loaded routes. */
import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { sessionRepository } from "../server/services/auth/sessionRepository";
import { lockPressingConfirmationTx } from "../server/routes/factory/lockPressingConfirmationTx";
import { registerLazyRouteModule } from "../server/routes/lazyRouteRegistrar";

afterEach(() => vi.unstubAllEnvs());

const account = (w: FactoryWorld, company: number, code: string, subType: string | null = null) =>
  w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type, sub_type) VALUES ($1, $2::text, $2::text, 'Expense', $3) RETURNING id`,
    [company, `${w.tag}${code}`, subType]
  );
const item = (w: FactoryWorld, code: string) =>
  w.one(`INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, $3, 'PCS') RETURNING id`, [
    w.companyId,
    `${w.tag}${code}`,
    code,
  ]);

describe("a supplier partner company", () => {
  async function partner(w: FactoryWorld) {
    const source = await w.one(
      `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1, 'Source', 'erp', 'USD') RETURNING id`,
      [`${w.tag}E`]
    );
    await w.q(`UPDATE companies SET company_type = 'supplier_partner', parent_company_id = $1 WHERE id = $2`, [
      source,
      w.companyId,
    ]);
    return source;
  }

  it("grants a right only with the exact confirmation and a reason, and keeps other names for its items", () =>
    withFactoryWorld(async (w) => {
      await partner(w);
      const put = (permission: string, body: object) =>
        w.agent
          .put(`/api/sp/permissions/${w.userId}/${permission}`)
          .set("Idempotency-Key", `${w.tag}-${permission}`)
          .send(body);
      const full = { confirmation: "CHANGE SP PERMISSION", reason: "New cashier", enabled: true };
      expect((await put("sp_fly", full)).body.message).toBe("Unknown Supplier Partner permission");
      expect((await put("sp_sales_create", { ...full, confirmation: "yes" })).body.code).toBe(
        "SP_EXACT_CONFIRMATION_REQUIRED"
      );
      expect((await put("sp_sales_create", { ...full, reason: "x" })).body.code).toBe("SP_REASON_REQUIRED");
      const granted = await put("sp_sales_create", full);
      expect(granted.status, granted.text).toBe(200);
      expect(granted.body).toEqual({
        companyId: w.companyId,
        userId: w.userId,
        permission: "sp_sales_create",
        enabled: true,
      });
      expect((await put("sp_sales_create", { ...full, enabled: false })).status).toBe(200);
      expect(
        await w.q(`SELECT permission, enabled FROM sp_permission_grants WHERE company_id = $1`, [w.companyId])
      ).toEqual([{ permission: "sp_sales_create", enabled: false }]);
      const boot = await item(w, "BOOT");
      const name = (body: object) => w.agent.post("/api/sp/aliases").send(body);
      expect((await name({ aliasCode: "B1" })).body.message).toBe("aliasCode and stockItemId required");
      const made = await name({ aliasCode: " B1 ", stockItemId: boot });
      expect(made.status, made.text).toBe(200);
      expect(made.body).toMatchObject({ aliasCode: "B1", stockItemId: boot, description: null });
    }));

  it("lets a developer send a held entry to an account of the partner company, once", () =>
    withFactoryWorld(async (w) => {
      const source = await partner(w);
      const developer = await w.agentFor("Developer");
      const [held, target, foreign] = [
        await account(w, w.companyId, "HELD", "gc_mig_suspense"),
        await account(w, w.companyId, "FUEL"),
        await account(w, source, "OTHER"),
      ];
      const voucher = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount) VALUES ($1, $2, 'Journal', '2026-05-01', 5) RETURNING id`,
        [w.companyId, `J${w.tag}`]
      );
      const entry = await w.one(
        `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount) VALUES ($1, $2, 5, 0) RETURNING id`,
        [voucher, held]
      );
      const container = await w.one(
        `INSERT INTO sp_containers (company_id, container_number, invoice_date, invoice_number, supplier_name) VALUES ($1, $2, '2026-05-01', 'I1', 'Mill') RETURNING id`,
        [w.companyId, `${w.tag}C`]
      );
      const [run] = await w.q<{ id: string }>(
        `INSERT INTO sp_migration_rehearsal_runs (action, source_company_id, target_company_id, status) VALUES ('gc_containers', $1, $2, 'completed') RETURNING id`,
        [source, w.companyId]
      );
      const charge = await w.one(
        `INSERT INTO sp_migration_container_charges (run_id, source_company_id, target_company_id, source_container_id, sp_container_id, source_key, source_kind, charge_type, mapping_method, review_status)
         VALUES ($4, $1, $2, $3, $3, 'k', 'charge', 'duty', 'none', 'review') RETURNING id`,
        [source, w.companyId, container, run.id]
      );
      let key = 0;
      const map = (kind: string, id: number, targetLedgerAccountId: number | null) =>
        developer.post(`/api/sp/migration/${kind}/${id}/map`).set("Idempotency-Key", `${w.tag}-${++key}`).send({
          confirmation: "RUN SP MIGRATION",
          reason: "reviewed by hand",
          sourceCompanyId: source,
          targetCompanyId: w.companyId,
          targetLedgerAccountId,
        });
      const suspense = (id: number | null, line = entry) => map("gc-suspense-review", line, id);
      expect((await suspense(null)).body.message).toBe("targetEntryId and targetLedgerAccountId are required");
      expect((await suspense(foreign)).body.message).toBe("Target account does not belong to the target company.");
      const done = await suspense(target);
      expect(done.status, done.text).toBe(200);
      expect(await w.q(`SELECT ledger_account_id AS account FROM voucher_entries WHERE id = $1`, [entry])).toEqual([
        { account: target },
      ]);
      expect((await suspense(target)).status).toBe(404);
      const duty = (id: number | null, row = charge) => map("gc-container-charge-review", row, id);
      expect((await duty(null)).body.message).toBe("chargeId and targetLedgerAccountId are required");
      expect((await duty(foreign)).status).toBe(404);
      expect((await duty(target)).status).toBe(200);
      expect(
        await w.q(
          `SELECT review_status AS status, target_ledger_account_id AS account FROM sp_migration_container_charges WHERE id = $1`,
          [charge]
        )
      ).toEqual([{ status: "mapped", account: target }]);
    }));
});

describe("a pressing scan", () => {
  it("counts once for the operator's own machine, and says who already pressed the bale", () =>
    withFactoryWorld(async (w) => {
      const machine = (code: string) =>
        w.one(
          `INSERT INTO factory_pressing_machines (company_id, machine_code, name, active) VALUES ($1, $2::text, $2::text, true) RETURNING id`,
          [w.companyId, code]
        );
      const [first, second] = [await machine("M1"), await machine("M2")];
      const assign = (id: number) =>
        w.one(
          `INSERT INTO factory_pressing_assignments (company_id, machine_id, user_id, assigned_by) VALUES ($1, $2, $3, $3) RETURNING id`,
          [w.companyId, id, w.userId]
        );
      const assignment = await assign(first);
      const bale = (reference: string) =>
        w.one(
          `INSERT INTO factory_bales (company_id, reference_number, status, quantity, weight_kg) VALUES ($1, $2, 'IN_STOCK', 1, 40) RETURNING id`,
          [w.companyId, reference]
        );
      await bale("REF1");
      await bale("REF2");
      const uuid = (n: number) => `22222222-2222-4222-8222-22222222222${n}`;
      const body = { barcode: "ref1", machineId: first, assignmentId: assignment, requestId: uuid(1) };
      const scan = (more: object = {}) =>
        w.agent.post("/api/factory/pressing-machines/confirm").send({ ...body, ...more });
      expect((await scan()).status).toBe(201);
      expect((await scan()).status).toBe(200);
      expect((await scan({ barcode: "ref2" })).body.code).toBe("PRESSING_REQUEST_ID_REUSED");
      const again = await scan({ requestId: uuid(2) });
      expect(again.status).toBe(409);
      expect(again.text).toContain("REF1");
      expect((await scan({ requestId: uuid(3), barcode: "ref2", assignmentId: assignment + 1000000 })).body.code).toBe(
        "PRESSING_ASSIGNMENT_CHANGED"
      );
      expect(
        await w.q(`SELECT reference_number AS ref FROM factory_pressing_confirmations WHERE company_id = $1`, [
          w.companyId,
        ])
      ).toEqual([{ ref: "REF1" }]);
      // A second device can pass the first look-up and only meet the recorded scan under the lock.
      const locked = (reference: string) =>
        db.transaction((tx) =>
          lockPressingConfirmationTx(tx, w.companyId, w.userId, { ...body, barcode: reference }, reference)
        );
      expect(await locked("REF1")).toMatchObject({ done: true, value: { replayed: true } });
      await expect(locked("REF2")).rejects.toMatchObject({ code: "PRESSING_REQUEST_ID_REUSED" });
      await w.q(
        `INSERT INTO factory_pressing_corrections (company_id, confirmation_id, action, reason, supervisor_user_id)
         SELECT company_id, id, 'VOID', 'Wrong bale', $2 FROM factory_pressing_confirmations WHERE company_id = $1`,
        [w.companyId, w.userId]
      );
      await w.q(`UPDATE factory_pressing_confirmations SET voided_at = now(), voided_by = $2 WHERE company_id = $1`, [
        w.companyId,
        w.userId,
      ]);
      expect((await scan()).body.code).toBe("PRESSING_CONFIRMATION_VOIDED");
      await expect(locked("REF1")).rejects.toMatchObject({ code: "PRESSING_CONFIRMATION_VOIDED" });
      await w.q(`UPDATE factory_pressing_assignments SET unassigned_at = clock_timestamp() WHERE id = $1`, [
        assignment,
      ]);
      const moved = { machineId: second, assignmentId: await assign(second), barcode: "ref2", requestId: uuid(4) };
      expect((await scan(moved)).body.code).toBe("PRESSING_SESSION_STALE");
      await w.q(`UPDATE factory_pressing_sessions SET ended_at = clock_timestamp() WHERE company_id = $1`, [
        w.companyId,
      ]);
      expect((await scan(moved)).status).toBe(201);
      await w.q(`UPDATE factory_pressing_machines SET active = false WHERE id = $1`, [second]);
      expect((await scan({ ...moved, requestId: uuid(5) })).body.code).toBe("PRESSING_MACHINE_INACTIVE");
    }));
});

describe("a customer's proforma", () => {
  it("can be given to another customer of the company who has none by that name", () =>
    withFactoryWorld(async (w) => {
      const customer = (name: string) =>
        w.one(`INSERT INTO customers (company_id, legal_name, code) VALUES ($1, $2, $3) RETURNING id`, [
          w.companyId,
          name,
          `${w.tag}${name}`,
        ]);
      const [rosa, omar, lena] = [await customer("Rosa"), await customer("Omar"), await customer("Lena")];
      const proforma = (owner: number) =>
        w.one(`INSERT INTO customer_proformas (company_id, customer_id, name) VALUES ($1, $2, 'Spring') RETURNING id`, [
          w.companyId,
          owner,
        ]);
      const id = await proforma(rosa);
      await proforma(omar);
      const give = (targetCustomerId: unknown, who = id) =>
        w.agent.patch(`/api/factory/customer-proformas/${who}/transfer`).send({ targetCustomerId });
      expect((await give(null)).body.message).toBe("targetCustomerId is required");
      expect((await give(lena, 999999999)).status).toBe(404);
      expect((await give(rosa)).body.message).toBe("Target customer is the same as the current customer");
      expect((await give(999999999)).body.message).toBe("Target customer not found");
      const taken = await give(omar);
      expect(taken.status).toBe(409);
      expect(taken.body.message).toContain('Customer "Omar" already has a proforma named "Spring"');
      const done = await give(lena);
      expect(done.status, done.text).toBe(200);
      expect(await w.q(`SELECT customer_id AS customer FROM customer_proformas WHERE id = $1`, [id])).toEqual([
        { customer: lena },
      ]);
    }));
});

describe("a line added to a voucher", () => {
  it("is saved with an audit row on a draft, and refused when it would unbalance a live voucher or the role may not", () =>
    withFactoryWorld(async (w) => {
      const cash = await account(w, w.companyId, "CASH");
      const voucher = (number: string, optional: boolean, day = "2026-05-01", company = w.companyId) =>
        w.one(
          `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, optional) VALUES ($1, $2, 'Journal', $3, 5, $4) RETURNING id`,
          [company, `${w.tag}${number}`, day, optional]
        );
      const [draft, live] = [await voucher("D", true), await voucher("L", false)];
      const add = (voucherId: number | null, who = w.agent) =>
        who
          .post("/api/voucher-entries")
          .send({ voucherId, ledgerAccountId: cash, debitAmount: "5", creditAmount: "0", narration: "Fuel" });
      expect((await add(null)).body.message).toBe("Voucher ID is required");
      expect((await add(999999999)).status).toBe(404);
      expect((await add(live)).status).toBe(400);
      const manager = await w.agentFor("Manager");
      expect((await add(draft, manager)).body.message).toBe("Managers can only create entries for today's vouchers");
      const cashier = await w.agentFor("User");
      expect((await add(draft, cashier)).status).toBe(403);
      const done = await add(draft);
      expect(done.status, done.text).toBe(200);
      expect(done.body).toMatchObject({ voucherId: draft, ledgerAccountId: cash, narration: "Fuel" });
      expect(
        await w.q(`SELECT voucher_id AS voucher FROM voucher_entries WHERE voucher_id = ANY($1)`, [[draft, live]])
      ).toEqual([{ voucher: draft }]);
      const audit = await w.q(
        `SELECT changes FROM audit_log WHERE company_id = $1 AND table_name = 'vouchers' AND record_id = $2`,
        [w.companyId, draft]
      );
      expect(JSON.stringify(audit)).toContain("entryAdded");
    }));
});

describe("transfer suggestions", () => {
  it("say when nothing qualifies, record what was imported, and restart only for an administrator", () =>
    withFactoryWorld(async (w) => {
      await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
      const shop = await w.one(`INSERT INTO locations (company_id, name, code) VALUES ($1, 'Shop', $2) RETURNING id`, [
        w.companyId,
        `${w.tag}S`,
      ]);
      const boot = await item(w, "BOOT");
      const suggest = (body: object) =>
        w.agent
          .post("/api/stock-transfers/smart-preview")
          .send({ destinationLocationId: shop, sourceLocationIds: [w.locationId], ...body });
      expect((await suggest({ sourceLocationIds: [shop] })).status).toBe(400);
      const empty = await suggest({ targetQuantity: 20 });
      expect(empty.status, empty.text).toBe(200);
      expect(empty.body).toMatchObject({
        targetQuantity: 20,
        achievedQuantity: 0,
        shortfallQuantity: 20,
        shortfall: true,
        lines: [],
      });
      const record = await w.agent.post("/api/stock-transfers/smart-feedback/import").send({
        destinationLocationId: shop,
        sourceLocationIds: [w.locationId],
        items: [{ stockItemId: boot, sourceLocationId: w.locationId, quantity: 3 }],
        feedbackSessionId: empty.body.feedbackSessionId,
      });
      expect(record.status, record.text).toBe(200);
      const summary = (days: number) => w.agent.get("/api/stock-transfers/smart-feedback/summary").query({ days });
      expect((await summary(3)).status).toBe(400);
      expect((await summary(30)).status).toBe(200);
      const clerk = await w.agentFor("Manager");
      expect((await clerk.post("/api/stock-transfers/smart-feedback/reset").send({})).status).toBe(403);
      expect((await w.agent.post("/api/stock-transfers/smart-feedback/reset").send({})).body).toMatchObject({
        success: true,
      });
    }));
});

describe("open sessions", () => {
  it("are listed for one user, one company without its developers, or everyone, and end one by one", () =>
    withFactoryWorld(async (w) => {
      const open = (sid: string, role: string, company = w.companyId, expires = "1 hour") =>
        w.q(`INSERT INTO session (sid, sess, expire) VALUES ($1, $2, now() + $3::interval)`, [
          `${w.tag}${sid}`,
          JSON.stringify({ userId: w.userId, currentCompanyId: company, currentRole: role }),
          expires,
        ]);
      await open("a", "Admin");
      await open("b", "Developer");
      await open("c", "Admin", w.companyId + 1);
      await open("old", "Admin", w.companyId, "-1 hour");
      const mine = async (all: boolean, company?: number) =>
        (await sessionRepository.listActiveSessions(w.userId, all, company))
          .map((row) => row.sid)
          .filter((sid) => sid.startsWith(w.tag))
          .map((sid) => sid.slice(w.tag.length))
          .sort();
      expect(await mine(false)).toEqual(["a", "b", "c"]);
      expect(await mine(true, w.companyId)).toEqual(["a"]);
      expect(await mine(true)).toEqual(["a", "b", "c"]);
      expect((await sessionRepository.getSession(`${w.tag}a`))?.sid).toBe(`${w.tag}a`);
      await sessionRepository.deleteSession(`${w.tag}a`);
      expect(await sessionRepository.getSession(`${w.tag}a`)).toBeNull();
      await sessionRepository.deleteOtherUserSessions(w.userId, `${w.tag}b`);
      expect(await mine(false)).toEqual(["b"]);
      expect(await sessionRepository.getLatestGeoByIp([])).toEqual([]);
    }));
});

describe("routes loaded on first use", () => {
  it("load once in production, only for their own paths, and try again after a failed load", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const app = express();
    let loads = 0;
    await registerLazyRouteModule(app, {
      prefixes: ["/late"],
      load: () => {
        loads += 1;
        if (loads === 1) return Promise.reject(new Error("disk"));
        return Promise.resolve(
          (router) => void router.get("/late/hello", (_req, res) => void res.json({ hello: true }))
        );
      },
    });
    app.use((_req, res) => void res.status(404).json({ missed: true }));
    app.use(
      (_error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) =>
        void res.status(500).json({ failed: true })
    );
    const get = async (path: string) => (await request(app).get(path)).body;
    expect(await get("/later")).toEqual({ missed: true });
    expect(loads).toBe(0);
    expect(await get("/late/hello")).toEqual({ failed: true });
    expect(await get("/late/hello")).toEqual({ hello: true });
    expect(await get("/late/hello")).toEqual({ hello: true });
    expect(await get("/late/none")).toEqual({ missed: true });
    expect(loads).toBe(2);
  });
});
