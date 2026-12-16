/**
 * POS location checks and cold-cache report limits that protect the database
 * pool: a POS user reaches only an assigned location, a database failure
 * during the check goes to Express's error handler instead of crashing the
 * process, and the runtime guard lets one net-profit calculation run at a time.
 */
import { execFileSync } from "node:child_process";
import { describe, expect, it, vi } from "vitest";

import type { Request, Response } from "express";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import type { RequestDouble } from "./helpers/routeCapture";
import { indexDefinition } from "./helpers/schemaManifest";
import { checkPOSLocation } from "../server/auth";
import { db } from "../server/db";
import { defined } from "@shared/defined";

/** The part of Express's response the location check writes a refusal to. */
interface JsonResponse {
  status(code: number): JsonResponse;
  json(body: unknown): JsonResponse;
}

function call(req: RequestDouble) {
  let status = 200;
  const res: JsonResponse = {
    status(code: number) {
      status = code;
      return res;
    },
    json: () => res,
  };
  const next = vi.fn();
  return { run: () => checkPOSLocation(req as Request, res as Response, next), status: () => status, next };
}

describe("POS location authorization", () => {
  it("admits only an assigned location for a POS user", async () => {
    await withFactoryWorld(async (world) => {
      const other = await world.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Other') RETURNING id`,
        [world.companyId, `O${world.tag}`.slice(0, 20)]
      );
      await world.q(`INSERT INTO user_locations (user_id, company_id, location_id) VALUES ($1, $2, $3)`, [
        world.userId,
        world.companyId,
        world.locationId,
      ]);
      const base = { user: { id: world.userId, role: "POS" }, session: { currentCompanyId: world.companyId } };

      const assigned = call({ ...base, params: { locationId: String(world.locationId) }, body: {}, query: {} });
      await assigned.run();
      expect(assigned.next).toHaveBeenCalledWith();

      const foreign = call({ ...base, params: { locationId: String(other) }, body: {}, query: {} });
      await foreign.run();
      expect(foreign.status()).toBe(403);
      expect(foreign.next).not.toHaveBeenCalled();
    });
  });

  it("hands a database failure to the Express error handler", async () => {
    const failure = new Error("connection pool exhausted");
    const select = vi.spyOn(db, "select").mockImplementation(() => {
      throw failure;
    });
    try {
      const pos = call({
        user: { id: "u1", role: "POS" },
        session: { currentCompanyId: 7 },
        params: { locationId: "3" },
        body: {},
        query: {},
      });
      await expect(pos.run()).resolves.toBeUndefined();
      expect(pos.next).toHaveBeenCalledWith(failure);
    } finally {
      select.mockRestore();
    }
  });

  it("indexes the per-user, per-company, per-location lookup", () => {
    expect(indexDefinition("user_locations_user_company_location_idx")).toContain("(user_id, company_id, location_id)");
  });
});

describe("runtime concurrency guard", () => {
  it("runs one cold-cache net-profit calculation at a time and queues the rest", () => {
    const script = `
      await import("./server/runtimeMemoryGuard.mjs");
      const http = await import("node:http");
      let active = 0;
      const peak = {};
      const server = http.createServer((req, res) => {
        const path = new URL(req.url, "http://local").pathname;
        active += 1;
        peak[path] = Math.max(peak[path] ?? 0, active);
        setTimeout(() => { active -= 1; res.end("ok"); }, 60);
      });
      server.listen(0, "127.0.0.1", async () => {
        const base = "http://127.0.0.1:" + server.address().port;
        const statuses = {};
        for (const path of ["/api/stats/net-profit", "/api/ledger-accounts"]) {
          statuses[path] = await Promise.all([1, 2, 3].map(() => fetch(base + path).then((r) => r.status)));
        }
        process.stdout.write("\\nGUARD " + JSON.stringify({ peak, statuses }) + "\\n");
        server.close();
        process.exit(0);
      });`;
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      cwd: process.cwd(),
      encoding: "utf8",
      timeout: 60_000,
    });
    const line = defined(
      output.split("\n").find((entry) => entry.startsWith("GUARD ")),
      "line"
    );
    const result = JSON.parse(line.slice("GUARD ".length));
    expect(result.peak["/api/stats/net-profit"]).toBe(1);
    expect(result.peak["/api/ledger-accounts"]).toBe(2);
    expect(result.statuses["/api/stats/net-profit"]).toEqual([200, 200, 200]);
  });
});
