import { describe, expect, it } from "vitest";
import type { Request, Response } from "express";
import type { ActiveCompanyPermissionContext } from "../server/services/security/activeCompanyPermissionContext";
import { serveCompleteHistory, assertHistoryCapacity } from "../server/lib/completeHistorySnapshot";
import {
  validateCompleteHistoryPage,
  appendUniqueHistoryRows,
  type CompleteHistoryPage,
} from "../client/src/lib/completeHistoryPageValidation";
import { defined } from "@shared/defined";

const ctx = {
  userId: "history-regression",
  companyId: 17,
  role: "Admin",
  assignedLocationId: null,
  posViewOnly: false,
} as ActiveCompanyPermissionContext;
async function page(
  query: Record<string, string>,
  source: () => Promise<{ items: { id: number }[]; metadata?: unknown }>,
  identity = { report: "test" },
  context = ctx
) {
  const historyQuery: Request["query"] = {
    history: "complete",
    historyCompanyId: "17",
    historyLimit: "1000",
    ...query,
  };
  const req = { path: "/test/history", query: historyQuery } as Request;
  const result: { status: number; body?: CompleteHistoryPage<{ id: number }> } = { status: 200 };
  const res = {
    locals: {},
    setHeader(..._args: unknown[]) {
      return this;
    },
    status(code: number) {
      result.status = code;
      return this;
    },
    json(body: unknown) {
      result.body = body as CompleteHistoryPage<{ id: number }>;
      return this;
    },
  } as Response;
  await serveCompleteHistory(req, res, context, identity, source);
  return result;
}

describe("complete history snapshots", () => {
  it("reads 25017 rows consistently after the underlying source is edited", async () => {
    let rows = Array.from({ length: 25017 }, (_, i) => ({ id: i + 1 }));
    let reads = 0;
    const source = async () => {
      reads++;
      return { items: rows, metadata: { opening: 99 } };
    };
    const first = await page({}, source);
    expect(first.status).toBe(200);
    expect(defined(first.body, "first.body").metadata).toEqual({ opening: 99 });
    const items: { id: number }[] = [];
    const seen = new Set<string>();
    const token = defined(first.body, "first.body").snapshotToken;
    let body = first.body;
    let offset = 0;
    rows = [{ id: 99999 }];
    for (;;) {
      const current = validateCompleteHistoryPage<{ id: number }, unknown>(body, {
        companyId: 17,
        offset,
        token,
        total: 25017,
      });
      appendUniqueHistoryRows(items, seen, current.items, (row) => String(row.id));
      if (current.nextOffset === null) break;
      offset = current.nextOffset;
      const next = await page({ historyToken: token, historyOffset: String(offset) }, source);
      expect(next.status).toBe(200);
      body = next.body;
    }
    expect(reads).toBe(1);
    expect(items.map((row) => row.id)).toEqual(Array.from({ length: 25017 }, (_, i) => i + 1));
    expect((await page({ historyToken: token }, source, { report: "different" })).status).toBe(409);
    expect(
      (await page({ historyToken: token }, source, { report: "test" }, { ...ctx, userId: "another-user" })).status
    ).toBe(409);
    expect((await page({ historyToken: token }, source, { report: "test" }, { ...ctx, companyId: 18 })).status).toBe(
      409
    );
    expect((await page({ historyToken: token + "bad" }, source)).status).toBe(409);
  });
  it("rejects incomplete and duplicate pages and excessive capacity", () => {
    const expected = { companyId: 17, offset: 0, token: "token", total: 2 };
    const valid = {
      companyId: 17,
      snapshotToken: "token",
      offset: 0,
      total: 2,
      items: [{ id: 1 }],
      nextOffset: 1,
      metadata: null,
    };
    expect(() => validateCompleteHistoryPage(valid, expected)).not.toThrow();
    expect(() => validateCompleteHistoryPage({ ...valid, nextOffset: null }, expected)).toThrow();
    expect(() => validateCompleteHistoryPage({ ...valid, nextOffset: 2 }, expected)).toThrow();
    expect(() => validateCompleteHistoryPage({ ...valid, snapshotToken: "other" }, expected)).toThrow();
    expect(() => validateCompleteHistoryPage({ ...valid, total: 3 }, expected)).toThrow();
    expect(() => validateCompleteHistoryPage({ ...valid, items: [], nextOffset: 0 }, expected)).toThrow();
    expect(() => appendUniqueHistoryRows([], new Set(["1"]), [{ id: 1 }], (row) => String(row.id))).toThrow();
    expect(() => assertHistoryCapacity(250001)).toThrow();
    expect(() => assertHistoryCapacity(250000)).not.toThrow();
  });
  it("rejects an oversized page and limits concurrent snapshot preparation", async () => {
    const expected = { companyId: 17, offset: 0 };
    const base = { companyId: 17, snapshotToken: "token", offset: 0, metadata: null };
    expect(() =>
      validateCompleteHistoryPage({ ...base, total: 250001, items: [{ id: 1 }], nextOffset: 1 }, expected)
    ).toThrow();
    expect(() =>
      validateCompleteHistoryPage(
        { ...base, total: 1001, items: Array.from({ length: 1001 }, (_, id) => ({ id })), nextOffset: null },
        expected
      )
    ).toThrow();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const source = async () => {
      await gate;
      return { items: [{ id: 1 }] };
    };
    const first = page({}, source),
      second = page({}, source);
    try {
      await expect(page({}, source)).rejects.toThrow("Too many histories");
    } finally {
      release();
      await Promise.all([first, second]);
    }
    await expect(
      page({}, async () => {
        throw new Error("injected read failure");
      })
    ).rejects.toThrow("injected read failure");
    expect(defined((await page({}, async () => ({ items: [{ id: 2 }] }))).body, "page body").items).toEqual([
      { id: 2 },
    ]);
  });
});
