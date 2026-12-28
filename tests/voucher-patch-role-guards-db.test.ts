/**
 * PATCH /api/vouchers/:id (server/routes/vouchers/sales-update/update.ts)
 * against PostgreSQL, one rolled-back transaction per test.
 *
 * Pinned: a read-only migrated voucher is refused; a POS user may only re-date
 * a Stock Transfer (audited) and nothing else; a Manager may edit only today's
 * vouchers; other non-admin roles are refused; suspending a voucher dated in a
 * closed period is refused with the correction policy's 409; and a line
 * replacement stores a missing amount as 0 and a missing narration as empty.
 * Every refusal leaves the voucher and its lines as they were.
 */
import express, { type RequestHandler } from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { registerVoucherUpdateRoutes } from "../server/routes/vouchers/sales-update/update";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeBooks } from "./helpers/dispatchFlowFixture";
import { ledger, line, nextSeq } from "./helpers/voucherReadFixture";

const today = new Date();
const localToday = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
  .map((part) => String(part).padStart(2, "0"))
  .join("-");

/** The route's own handler with a given session, without the shared guards that answer first in the full app. */
function handlerWith(session: Record<string, unknown>) {
  const routes = express();
  const patch = vi.spyOn(routes, "patch");
  registerVoucherUpdateRoutes(routes);
  const handler = patch.mock.calls[0].at(-1) as RequestHandler;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { session });
    next();
  });
  app.patch("/api/vouchers/:id", handler);
  return request(app);
}

async function voucherRow(
  w: FactoryWorld,
  fields: { type?: string; date?: string; number?: string; sourceModule?: string | null } = {}
) {
  const id = await w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, description, source_module)
     VALUES ($1, $2, $3, $4, 100, 'original', $5) RETURNING id`,
    [
      w.companyId,
      fields.number ?? `${w.tag}-V${nextSeq()}`,
      fields.type ?? "Journal",
      fields.date ?? "2026-05-01",
      fields.sourceModule ?? null,
    ]
  );
  const cash = await ledger(w, "Till", "Cash");
  const rent = await ledger(w, "Rent", "Expense");
  await line(w, id, { ledger_account_id: rent }, "100");
  await line(w, id, { ledger_account_id: cash }, "0", "100");
  return { id, cash, rent };
}

const state = async (w: FactoryWorld, id: number) => ({
  header: (await w.q(`SELECT voucher_date::text AS date, description, optional FROM vouchers WHERE id = $1`, [id]))[0],
  lines: await w.q(
    `SELECT ledger_account_id, debit_amount::text, credit_amount::text, narration FROM voucher_entries
      WHERE voucher_id = $1 ORDER BY id`,
    [id]
  ),
});

describe("PATCH /api/vouchers/:id role and record guards", () => {
  it("refuses read-only migrated vouchers", () =>
    withFactoryWorld(async (w) => {
      for (const fields of [{ sourceModule: "SP_MIGRATION_READONLY" }, { number: `MIG-${w.tag}` }]) {
        const { id } = await voucherRow(w, fields);
        const before = await state(w, id);
        const res = await w.agent.patch(`/api/vouchers/${id}`).send({ description: "changed" });
        expect(res.status).toBe(403);
        expect(res.body.message).toMatch(/read-only mode/);
        expect(await state(w, id)).toEqual(before);
      }
    }));

  it("checks the id, company and role itself, behind the shared record guard", () =>
    withFactoryWorld(async (w) => {
      const { id } = await voucherRow(w);
      const before = await state(w, id);
      const edit = async (session: Record<string, unknown>, voucherId: string | number) => {
        const res = await handlerWith(session).patch(`/api/vouchers/${voucherId}`).send({ description: "changed" });
        return [res.status, res.body.message];
      };
      const admin = { userId: 1, currentRole: "Admin", currentCompanyId: w.companyId };
      expect(await edit(admin, "abc")).toEqual([400, "Invalid voucher ID"]);
      expect(await edit(admin, 2147483000)).toEqual([404, "Voucher not found"]);
      expect(await edit({ ...admin, currentCompanyId: w.companyId + 1 }, id)).toEqual([
        403,
        "Access denied: Voucher belongs to a different company",
      ]);
      expect(await edit({ userId: 1, currentCompanyId: w.companyId }, id)).toEqual([403, "User role not found"]);
      // This is an ERP address: a Factory company remembered from another tab does not open its vouchers.
      expect(await edit({ userId: 1, currentRole: "Admin", factoryCompanyId: w.companyId }, id)).toEqual([
        403,
        "Access denied: Voucher belongs to a different company",
      ]);
      expect(await state(w, id)).toEqual(before);
    }));

  it("lets a POS user re-date a Stock Transfer only", () =>
    withFactoryWorld(async (w) => {
      const pos = await w.agentFor("POS");
      const journal = await voucherRow(w);
      const journalBefore = await state(w, journal.id);
      const refused = await pos.patch(`/api/vouchers/${journal.id}`).send({ voucherDate: "2026-05-02" });
      expect([refused.status, refused.body.message]).toEqual([
        403,
        "Access denied: This resource is not available for POS users",
      ]);
      expect(await state(w, journal.id)).toEqual(journalBefore);

      const transfer = await voucherRow(w, { type: "Stock Transfer" });
      const before = await state(w, transfer.id);
      // Without a date the POS edit changes nothing (a description is not a POS edit).
      const noop = await pos.patch(`/api/vouchers/${transfer.id}`).send({ description: "ignored" });
      expect([noop.status, noop.body]).toEqual([200, { id: transfer.id }]);
      expect(await state(w, transfer.id)).toEqual(before);

      const redated = await pos.patch(`/api/vouchers/${transfer.id}`).send({ voucherDate: "2026-05-03" });
      expect([redated.status, redated.body]).toEqual([
        200,
        // The version the transfer form saves its lines against.
        { id: transfer.id, voucherDate: "2026-05-03", editVersion: expect.stringMatching(/^[0-9a-f]{32}$/) },
      ]);
      expect((await state(w, transfer.id)).header.date).toBe("2026-05-03");
      const audits = await w.q(`SELECT changes FROM audit_log WHERE table_name = 'vouchers' AND record_id = $1`, [
        String(transfer.id),
      ]);
      expect(JSON.stringify(audits)).toContain("posDateEdit");
    }));

  it("lets a Manager edit only today's vouchers and refuses other roles", () =>
    withFactoryWorld(async (w) => {
      const manager = await w.agentFor("Manager");
      const old = await voucherRow(w);
      const oldBefore = await state(w, old.id);
      const refused = await manager.patch(`/api/vouchers/${old.id}`).send({ description: "changed" });
      expect([refused.status, refused.body.message]).toEqual([403, "Managers can only edit today's vouchers"]);
      expect(await state(w, old.id)).toEqual(oldBefore);

      const fresh = await voucherRow(w, { date: localToday });
      const allowed = await manager.patch(`/api/vouchers/${fresh.id}`).send({ description: "fixed typo" });
      expect(allowed.status, JSON.stringify(allowed.body)).toBe(200);
      expect((await state(w, fresh.id)).header.description).toBe("fixed typo");

      const tester = await w.agentFor("ERP Tester");
      const denied = await tester.patch(`/api/vouchers/${fresh.id}`).send({ description: "nope" });
      expect([denied.status, denied.body.message]).toEqual([403, "Insufficient permissions to edit vouchers"]);
      expect((await state(w, fresh.id)).header.description).toBe("fixed typo");
    }));
});

describe("PATCH /api/vouchers/:id edits", () => {
  it("refuses to suspend a voucher dated in a closed period", () =>
    withFactoryWorld(async (w) => {
      const { id } = await voucherRow(w, { date: "2026-01-15" });
      await closeBooks(w, "2026-03-31");
      const before = await state(w, id);
      const res = await w.agent.patch(`/api/vouchers/${id}`).send({ optional: true });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD");
      expect(await state(w, id)).toEqual(before);
    }));

  it("suspends an open-period voucher and stores replacement lines with defaults", () =>
    withFactoryWorld(async (w) => {
      const { id, cash, rent } = await voucherRow(w);
      const suspended = await w.agent.patch(`/api/vouchers/${id}`).send({ optional: true });
      expect(suspended.status, JSON.stringify(suspended.body)).toBe(200);
      expect((await state(w, id)).header.optional).toBe(true);

      const replaced = await w.agent.patch(`/api/vouchers/${id}`).send({
        optional: false,
        entries: [
          { ledgerAccountId: rent, debitAmount: "40" },
          { ledgerAccountId: cash, creditAmount: "40", narration: "paid" },
        ],
      });
      expect(replaced.status, JSON.stringify(replaced.body)).toBe(200);
      expect((await state(w, id)).lines).toEqual([
        { ledger_account_id: rent, debit_amount: "40.00", credit_amount: "0.00", narration: "" },
        { ledger_account_id: cash, debit_amount: "0.00", credit_amount: "40.00", narration: "paid" },
      ]);
    }));
});
