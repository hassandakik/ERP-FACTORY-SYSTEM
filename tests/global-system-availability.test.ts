import { afterAll, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { COMPANY_ROLE_NAMES } from "@shared/accessControlV2RolePermissions";
import { SYSTEM_OFFLINE_CODE, SYSTEM_OFFLINE_DURATION_MS } from "@shared/systemAvailability";

import { pool } from "../server/db";
import { readGlobalOfflineUntil, setGlobalSystemOffline } from "../server/services/globalSystemAvailability";
import { systemAvailabilityBoundary } from "../server/middleware/systemAvailabilityBoundary";

/** Keeps the one global setting in memory, so the test never locks a shared database. */
const state = { value: null as string | null };
const query = vi.spyOn(pool, "query");
afterAll(() => query.mockRestore());

function application(role: string) {
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { session: { userId: "test-user", currentRole: role } });
    next();
  });
  app.use(systemAvailabilityBoundary);
  app.all("/api/test", (_req, res) => res.sendStatus(200));
  app.get("/api/auth/me", (_req, res) => res.sendStatus(200));
  return app;
}

describe("global system availability", () => {
  it("defaults online, gates every non-Developer role, restores early and expires automatically", async () => {
    query.mockImplementation(async (sql: string, parameters: string[]) => {
      if (sql.startsWith("INSERT")) state.value = parameters[1];
      return { rows: state.value == null ? [] : [{ value: state.value }] };
    });

    expect(await readGlobalOfflineUntil()).toBe(0);
    expect((await request(application("Owner")).post("/api/test")).status).toBe(200);
    const started = Date.now();
    const until = await setGlobalSystemOffline(true);
    expect(until).toBeGreaterThanOrEqual(started + SYSTEM_OFFLINE_DURATION_MS);
    expect(until).toBeLessThanOrEqual(Date.now() + SYSTEM_OFFLINE_DURATION_MS);

    for (const role of COMPANY_ROLE_NAMES) {
      for (const method of ["get", "post"] as const) {
        const response = await request(application(role))[method]("/api/test");
        expect(response.status).toBe(role === "Developer" ? 200 : 503);
        if (role !== "Developer") expect(response.body.code).toBe(SYSTEM_OFFLINE_CODE);
      }
    }
    expect((await request(application("View Only")).get("/api/auth/me")).status).toBe(200);

    await setGlobalSystemOffline(false);
    expect((await request(application("POS")).post("/api/test")).status).toBe(200);
    const nextUntil = await setGlobalSystemOffline(true);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(nextUntil + 1);
      expect((await request(application("Manager")).get("/api/test")).status).toBe(200);
    } finally {
      vi.useRealTimers();
      await setGlobalSystemOffline(false);
    }
  });
});
