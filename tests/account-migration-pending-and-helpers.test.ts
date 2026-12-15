/**
 * Account migration support (server/routes/admin/registerAccountMigrationPendingRoutes.ts).
 *
 * Pinned over HTTP, one rolled-back transaction per test: the pending list
 * returns only saved, not-undone migrations between companies the user can
 * access, without the internal control snapshots, and is Admin/Developer only.
 * Directly: id parsing, destination code and clearing-account allocation
 * (which refuses a selected or deleted clearing account and writes nothing
 * then), saved-snapshot parsing and the error-to-status mapping.
 */
import type { Response } from "express";
import { describe, expect, it, vi } from "vitest";

import { logger } from "../server/lib/logger";
import { db } from "../server/db";
import {
  AccountMigrationConflict,
  EXECUTE_ACTION,
  UNDO_ACTION,
  baseAmount,
  getOrCreateMigrationClearingAccount,
  idArray,
  respondWithError,
  savedMigration,
  uniqueDestinationCode,
} from "../server/routes/admin/registerAccountMigrationPendingRoutes";
import { CompanyAccessError } from "../server/security/companyAccessBoundary";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const PENDING = "/api/admin/account-migration/pending";

function snapshot(migrationId: string, src: number, dest: number, extra: Record<string, unknown> = {}) {
  return {
    version: 2,
    migrationId,
    srcCompanyId: src,
    destCompanyId: dest,
    accountIds: [11],
    movedVoucherIds: [21],
    accounts: [{ accountId: 11, originalCode: "1100", finalCode: "1100-MIGRATED", internal: "hidden" }],
    controls: { secret: true },
    splitVouchers: [],
    ...extra,
  };
}

const audit = (w: FactoryWorld, companyId: number, action: string, identifier: string, changes: unknown) =>
  w.q(
    `INSERT INTO audit_log (user_id, username, company_id, action, table_name, record_identifier, changes)
     VALUES ($1, $2, $3, $4, 'ledger_accounts', $5, $6::jsonb)`,
    [w.userId, w.username, companyId, action, identifier, JSON.stringify(changes)]
  );

async function memberCompany(w: FactoryWorld, suffix: string) {
  const id = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
    `${w.tag}${suffix}`,
  ]);
  await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [w.userId, id]);
  return id;
}

describe("pending account migrations", () => {
  it("lists only saved, accessible, not-undone migrations without internal snapshots", () =>
    withFactoryWorld(async (w) => {
      const temp = await memberCompany(w, "T");
      const foreign = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
        `${w.tag}F`,
      ]);
      await audit(w, w.companyId, EXECUTE_ACTION, "keep", snapshot("keep", w.companyId, temp));
      await audit(w, w.companyId, EXECUTE_ACTION, "v1", { ...snapshot("v1", temp, w.companyId), version: 1 });
      await audit(w, w.companyId, EXECUTE_ACTION, "undone", snapshot("undone", w.companyId, temp));
      await audit(w, temp, UNDO_ACTION, "undone", {});
      await audit(w, w.companyId, EXECUTE_ACTION, "foreign", snapshot("foreign", w.companyId, foreign));
      await audit(w, w.companyId, EXECUTE_ACTION, "broken", { version: 3 });
      await audit(w, w.companyId, EXECUTE_ACTION, "nullish", null);

      const res = await w.agent.get(PENDING);
      expect(res.status).toBe(200);
      expect(res.body.map((m: { migrationId: string }) => m.migrationId).sort()).toEqual(["keep", "v1"]);
      expect(res.body.find((m: { migrationId: string }) => m.migrationId === "keep")).toEqual({
        migrationId: "keep",
        srcCompanyId: w.companyId,
        destCompanyId: temp,
        accountIds: [11],
        movedVoucherIds: [21],
        accounts: [{ accountId: 11, originalCode: "1100", finalCode: "1100-MIGRATED" }],
      });
      const manager = await w.agentFor("Manager");
      expect((await manager.get(PENDING)).status).toBe(403);
    }));

  it("refuses a user whose company access was removed", () =>
    withFactoryWorld(async (w) => {
      await audit(w, w.companyId, EXECUTE_ACTION, "keep", snapshot("keep", w.companyId, w.companyId));
      await w.q(`DELETE FROM user_company_roles WHERE user_id = $1`, [w.userId]);
      const res = await w.agent.get(PENDING);
      expect([res.status, res.body.code]).toEqual([403, "ACTIVE_COMPANY_ROLE_REQUIRED"]);
    }));
});

describe("account migration helpers", () => {
  it("parses id batches and allocates unique destination codes", () => {
    expect(idArray([3, "3", 4])).toEqual([3, 4]);
    expect(idArray([])).toBeNull();
    expect(idArray([], true)).toEqual([]);
    expect(idArray([1, 0])).toBeNull();
    expect(idArray("1")).toBeNull();
    expect(idArray(Array.from({ length: 201 }, (_, i) => i + 1))).toBeNull();
    const occupied = new Set(["1100", "1100-MIGRATED"]);
    expect(uniqueDestinationCode(" 1200 ", occupied)).toBe("1200");
    expect(uniqueDestinationCode("1100", occupied)).toBe("1100-MIGRATED-2");
    expect(uniqueDestinationCode("1300", new Set(["1300"]))).toBe("1300-MIGRATED");
    expect(occupied.has("1100-MIGRATED-2")).toBe(true);
  });

  it("parses saved snapshots and base amounts", () => {
    expect(savedMigration(null)).toBeNull();
    expect(savedMigration({ ...snapshot("a", 1, 2), controls: null })).toBeNull();
    expect(savedMigration({ ...snapshot("a", 1, 2), splitVouchers: "x" })).toBeNull();
    expect(savedMigration({ ...snapshot("a", 1, 2), version: 1, splitVouchers: undefined })?.version).toBe(1);
    expect(savedMigration(snapshot("a", 1, 2))?.migrationId).toBe("a");
    expect([baseAmount("12.5"), baseAmount(null), baseAmount(undefined), baseAmount("abc")]).toEqual([
      "12.500000",
      "0.000000",
      "0.000000",
      "0.000000",
    ]);
  });

  it("maps access, conflict and database errors to responses", () => {
    interface Collector {
      status(code: number): Collector;
      json(body: Record<string, unknown>): Collector;
    }
    const reply = (error: unknown) => {
      const sent: { status: number; body: Record<string, unknown> } = { status: 0, body: {} };
      const collector: Collector = {
        status(code: number) {
          sent.status = code;
          return collector;
        },
        json(body: Record<string, unknown>) {
          sent.body = body;
          return collector;
        },
      };
      respondWithError(collector as Response, error);
      return sent;
    };
    expect(reply(new CompanyAccessError(403, "No access", "COMPANY_ACCESS_DENIED"))).toEqual({
      status: 403,
      body: { message: "No access", code: "COMPANY_ACCESS_DENIED" },
    });
    expect(reply(new AccountMigrationConflict("Busy"))).toEqual({ status: 409, body: { message: "Busy" } });
    expect(reply(new AccountMigrationConflict("Gone", 404)).status).toBe(404);
    for (const code of ["23505", "23514", "23503"]) {
      const wrapped = Object.assign(new Error("outer"), {
        cause: { code, message: "dup", constraint: "c", detail: "d" },
      });
      expect(reply(wrapped)).toEqual({ status: 409, body: { message: "dup", constraint: "c", detail: "d" } });
    }
    expect(reply(new Error("boom")).status).toBe(500);
    expect(reply({}).body.message).toBe("Account migration failed");
  });

  it("logs a safe transfer stage and SQLSTATE without including financial or SQL parameters", () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    interface Collector {
      status(code: number): Collector;
      json(payload: unknown): Collector;
    }
    const collector: Collector = { status: () => collector, json: () => collector };
    try {
      respondWithError(
        collector as Response,
        new Error("query wrapper", {
          cause: { code: "P0001", message: "private journal narration", detail: "private amount" },
        }),
        "post-shared-vouchers"
      );
      expect(log).toHaveBeenCalledWith("[AccountMigration] Safe route failed", {
        event: "account_migration.post-shared-vouchers_failed",
        issueCodes: ["P0001"],
      });
    } finally {
      log.mockRestore();
    }
  });

  it("reuses, refuses or creates the clearing account", () =>
    withFactoryWorld(async (w) => {
      const accounts = () =>
        w.q<{ code: string; name: string }>(
          `SELECT code, name FROM ledger_accounts WHERE company_id = $1 ORDER BY id`,
          [w.companyId]
        );
      await w.q(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance) VALUES
           ($1, 'AM-TO-X', 'Other Co', 'Asset', '0')`,
        [w.companyId]
      );
      const params = {
        companyId: w.companyId,
        code: "AM-TO-X",
        name: "Other Co",
        accountType: "Asset" as const,
        selectedAccountIds: new Set<number>(),
      };
      const created = await db.transaction((tx) => getOrCreateMigrationClearingAccount(tx, params));
      expect([created.code, created.name, created.subType]).toEqual([
        "AM-TO-X-2",
        "Other Co (AM-TO-X-2)",
        "account_migration_clearing",
      ]);
      await w.q(`UPDATE ledger_accounts SET code = 'AM-FROM-X', name = 'Clearing' WHERE id = $1`, [created.id]);
      const reuse = { ...params, code: "AM-FROM-X", name: "Clearing" };
      const reused = await db.transaction((tx) => getOrCreateMigrationClearingAccount(tx, reuse));
      expect(reused.id).toBe(created.id);
      const before = await accounts();
      await expect(
        db.transaction((tx) =>
          getOrCreateMigrationClearingAccount(tx, { ...reuse, selectedAccountIds: new Set([created.id]) })
        )
      ).rejects.toThrow(/cannot be migrated in the same batch/);
      await w.q(`UPDATE ledger_accounts SET deleted_at = now() WHERE id = $1`, [created.id]);
      await expect(db.transaction((tx) => getOrCreateMigrationClearingAccount(tx, reuse))).rejects.toThrow(
        /is deleted/
      );
      expect(await accounts()).toEqual(before);
    }));
});
