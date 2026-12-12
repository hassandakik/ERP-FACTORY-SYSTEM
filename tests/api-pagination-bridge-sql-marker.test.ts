/**
 * The runtime pagination bridge leaves a response alone when the handler
 * already paged it in SQL (server/lib/sqlListPage.ts), and says explicitly
 * when it truncates one it still slices (X-Has-More, `hasMore`).
 */
import express from "express";
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";

import { sendLegacyListPage } from "../server/lib/sqlListPage";

beforeAll(async () => {
  await import("../server/runtime/apiPagination.mjs");
});

const rows = Array.from({ length: 120 }, (_, i) => ({ id: i + 1 }));

function app() {
  const server = express();
  // Still bridged: the handler returns everything.
  server.get("/api/vouchers", (_req, res) => res.json(rows));
  // Paged in SQL already: an offset page the bridge must not slice again.
  server.get("/api/factory/bales", (_req, res) => sendLegacyListPage(res, rows.slice(100), { limit: 100 }));
  return server;
}

describe("pagination bridge", () => {
  it("flags the rows it cuts from a legacy array and from a structured page", async () => {
    const legacy = await request(app()).get("/api/vouchers").expect(200);
    expect(legacy.body).toHaveLength(100);
    expect([legacy.headers["x-has-more"], legacy.headers["x-total-count"]]).toEqual(["true", "120"]);

    const page = await request(app()).get("/api/vouchers?limit=50&offset=100").expect(200);
    expect(page.body).toMatchObject({ total: 120, hasMore: false });
    expect(page.body.items).toHaveLength(20);
    const middle = await request(app()).get("/api/vouchers?limit=50").expect(200);
    expect(middle.body.hasMore).toBe(true);
  });

  it("passes a response already paged in SQL through untouched", async () => {
    const res = await request(app()).get("/api/factory/bales?offset=100").expect(200);
    expect(res.body).toEqual(rows.slice(100));
    expect(res.headers["x-has-more"]).toBe("false");
  });
});
