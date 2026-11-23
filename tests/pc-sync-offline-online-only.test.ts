/**
 * Full offline mode (Phase D5): the accounting writes that stay online-only
 * (server/offline/pcLocal/onlineOnlyRoutes.ts) are refused on a PC in entry
 * mode before any handler runs, while the Phase D edits taken offline reach
 * their routes to be recorded.
 */
import { describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import {
  makePcLocalReadOnlyGuard,
  PC_LOCAL_ENTRY_ROUTES,
  PC_LOCAL_EVIDENCE_ROUTES,
} from "../server/offline/pcLocal/localReadOnlyGuard";
import { PC_LOCAL_ONLINE_ONLY_ROUTES } from "../server/offline/pcLocal/onlineOnlyRoutes";

function app() {
  const reached: string[] = [];
  let connected = 0;
  const server = express();
  server.use(express.json());
  server.use((req, _res, next) => {
    (req as unknown as { session: object }).session = { userId: "u", currentCompanyId: 7 };
    next();
  });
  server.use(
    makePcLocalReadOnlyGuard({ OFFLINE_PC_LOCAL_MODE: "entry" }, async () => {
      connected += 1;
      throw new Error("stop after the guard let it through");
    })
  );
  server.use((req, res) => {
    reached.push(`${req.method} ${req.path}`);
    res.json({ ok: true });
  });
  return { server, reached, connections: () => connected };
}

describe("PC offline: online-only accounting writes", () => {
  it.each(PC_LOCAL_ONLINE_ONLY_ROUTES.map((entry) => [entry.route, entry.example]))(
    "refuses %s on a PC",
    async (_route, example) => {
      const { server, reached, connections } = app();
      const [method, path] = example.split(" ");
      const res = await request(server)[method.toLowerCase() as "post"](path).send({});
      expect(res.status).toBe(423);
      expect(res.body).toEqual({ code: "OFFLINE_PC_LOCAL_READ_ONLY" });
      expect(reached).toEqual([]);
      expect(connections()).toBe(0);
    }
  );

  it("lists none that the guard takes offline, each with a reason", () => {
    for (const entry of PC_LOCAL_ONLINE_ONLY_ROUTES) {
      expect(PC_LOCAL_ENTRY_ROUTES.has(entry.example)).toBe(false);
      expect(PC_LOCAL_EVIDENCE_ROUTES.some((pattern) => pattern.test(entry.example))).toBe(false);
      expect(entry.why.length).toBeGreaterThan(20);
    }
  });

  it("lets the Phase D edits through to be recorded", () => {
    for (const route of [
      "PATCH /api/credit-notes/41",
      "PUT /api/ledger-accounts/41",
      "PATCH /api/vouchers/41/journal",
      "PATCH /api/vouchers/41/purchase",
      "POST /api/vouchers/41/reverse",
      "DELETE /api/customers/41",
      "DELETE /api/suppliers/41",
    ]) {
      expect(
        PC_LOCAL_EVIDENCE_ROUTES.some((pattern) => pattern.test(route)),
        route
      ).toBe(true);
    }
  });
});
