import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { defined } from "@shared/defined";
import { db, pool } from "../server/db";
import {
  createGitContinuousSnapshot,
  GitContinuousSnapshotError,
  readGitContinuousSnapshot,
  resetGitContinuousSnapshotsForTests,
} from "../server/routes/git/gitContinuousSnapshots";
import { deleteFastAttachment, readFastAttachment, storeFastAttachment } from "../server/services/fastAttachments";
import { readTemporaryData, saveTemporaryData } from "../server/services/temporaryServerData";
import type { ActiveCompanyPermissionContext } from "../server/services/security/activeCompanyPermissionContext";

afterAll(async () => {
  await pool.end();
});

type HistoryServer = typeof import("../server/lib/completeHistorySnapshot");
interface HistoryPage {
  snapshotToken: string;
  items: { id: number }[];
  nextOffset: number | null;
}

/** A second copy of the module: its own memory, the same database. */
async function startHistoryServer(): Promise<HistoryServer> {
  vi.resetModules();
  return import("../server/lib/completeHistorySnapshot");
}

async function historyPage(server: HistoryServer, query: Record<string, string>, userId = "reader") {
  const context = { userId, companyId: 17, role: "Admin", assignedLocationId: null, posViewOnly: false };
  const req = {
    path: "/test/shared-history",
    query: { history: "complete", historyCompanyId: "17", historyLimit: "2", ...query },
  } as unknown as Request;
  const answer = { status: 200, body: {} as HistoryPage };
  const res = {
    locals: {},
    setHeader: () => res,
    status(code: number) {
      answer.status = code;
      return res;
    },
    json(body: HistoryPage) {
      answer.body = body;
      return res;
    },
  } as unknown as Response;
  let loads = 0;
  await server.serveCompleteHistory(req, res, context as ActiveCompanyPermissionContext, {}, async () => {
    loads++;
    return { items: [{ id: 1 }, { id: 2 }, { id: 3 }] };
  });
  return { ...answer, loads };
}

describe("data one server leaves for another", () => {
  it("continues a history on a server that did not load it, for its own reader only", async () => {
    const first = await historyPage(await startHistoryServer(), {});
    expect(first.body.items).toEqual([{ id: 1 }, { id: 2 }]);
    const other = await startHistoryServer();
    const next = { historyToken: first.body.snapshotToken, historyOffset: "2" };
    expect((await historyPage(other, next, "someone-else")).status).toBe(409);
    const second = await historyPage(other, next);
    expect(second).toMatchObject({ status: 200, loads: 0, body: { items: [{ id: 3 }], nextOffset: null } });
  });

  it("continues a container list after the server that made it restarted", async () => {
    const scope = `git:${randomUUID()}`;
    const first = await createGitContinuousSnapshot({
      scope,
      rows: [{ id: 1 }, { id: 2 }, { id: 3 }],
      facets: { statuses: ["Sea"] },
      summary: { totalCost: 30 },
      asOf: "2026-12-27T00:00:00.000Z",
      limit: 1,
    });
    const cursor = defined(first.nextCursor, "first page cursor");
    resetGitContinuousSnapshotsForTests();
    const second = await readGitContinuousSnapshot({ scope, cursor, limit: 1 });
    expect(second).toMatchObject({ containers: [{ id: 2 }], total: 3, facets: { statuses: ["Sea"] }, hasMore: true });

    resetGitContinuousSnapshotsForTests();
    await db.execute(sql`UPDATE temporary_server_data SET expires_at = now()`);
    await expect(readGitContinuousSnapshot({ scope, cursor, limit: 1 })).rejects.toThrow(GitContinuousSnapshotError);
  });

  it("returns a file exactly, stores no usable token and forgets it when withdrawn or expired", async () => {
    const buffer = Buffer.from([0, 255, 10, 13, 128]);
    const file = { buffer, fileName: "كشف حساب.pdf", contentType: "application/pdf" };
    const token = await storeFastAttachment(file, 60_000);
    expect(await readFastAttachment(token)).toEqual(file);
    const stored = await db.execute(sql`SELECT 1 FROM temporary_server_data WHERE id LIKE ${`%${token}%`}`);
    expect(stored.rows).toEqual([]);
    await deleteFastAttachment(token);
    expect(await readFastAttachment(token)).toBeNull();

    const id = randomUUID();
    await saveTemporaryData("test", id, buffer, -1);
    expect(await readTemporaryData("test", id)).toBeNull();
    const expired = sql`SELECT count(*)::int AS n FROM temporary_server_data WHERE expires_at <= now()`;
    expect((await db.execute(expired)).rows).toEqual([{ n: 1 }]);
    await saveTemporaryData("test", randomUUID(), buffer, 1000);
    expect((await db.execute(expired)).rows).toEqual([{ n: 0 }]);
  });
});
