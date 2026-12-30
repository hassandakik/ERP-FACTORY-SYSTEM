/**
 * Full offline mode: the writes that stay online-only
 * (ONLINE_ONLY_ROUTES in server/offline/factoryReplay/factoryOfflineRoutes.ts) are refused on a PC in entry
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
import { ONLINE_ONLY_ROUTES } from "../server/offline/factoryReplay/factoryOfflineRoutes";

const EXAMPLES = ONLINE_ONLY_ROUTES.map((entry) => `${entry.method} ${entry.path.replace(/:[A-Za-z]+/g, "41")}`);

function app() {
  const reached: string[] = [];
  let connected = 0;
  const server = express();
  server.use(express.json());
  server.use((req, _res, next) => {
    (req as { session: object }).session = { userId: "u", currentCompanyId: 7 };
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

describe("PC offline: online-only writes", () => {
  it("refuses every one on a PC before any handler runs", async () => {
    const { server, reached, connections } = app();
    for (const example of EXAMPLES) {
      const [method, path] = example.split(" ");
      const res = await request(server)[method.toLowerCase() as "post"](path).send({});
      expect(res.status, example).toBe(423);
      expect(res.body, example).toEqual({ code: "OFFLINE_PC_LOCAL_READ_ONLY" });
    }
    expect(reached).toEqual([]);
    expect(connections()).toBe(0);
  });

  it("lists none that the guard takes offline", () => {
    for (const example of EXAMPLES) {
      expect(PC_LOCAL_ENTRY_ROUTES.has(example), example).toBe(false);
      expect(
        PC_LOCAL_EVIDENCE_ROUTES.some((pattern) => pattern.test(example)),
        example
      ).toBe(false);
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
