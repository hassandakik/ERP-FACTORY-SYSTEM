import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";

const state = vi.hoisted(() => ({
  deletedTables: [] as string[],
  freightRow: null as null | Record<string, unknown>,
  ownsContainer: true,
  daybook: [] as unknown[],
  committed: false,
}));

vi.mock("../server/db", () => {
  const tx = {
    delete: (table: unknown) => ({
      where: () => {
        const name = getTableName(table as never);
        state.deletedTables.push(name);
        const rows = name === "container_freight" && state.freightRow ? [state.freightRow] : [];
        return Object.assign(Promise.resolve(rows), { returning: async () => rows });
      },
    }),
  };
  return {
    db: {
      transaction: async (fn: (t: typeof tx) => Promise<unknown>) => {
        const result = await fn(tx);
        state.committed = true;
        return result;
      },
      delete: () => {
        throw new Error("freight delete must run inside a transaction");
      },
    },
  };
});

vi.mock("../server/auth", () => ({
  requireAuth: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
}));

vi.mock("../server/routes/factory/docs-users/_helpers", () => ({
  verifyContainerOwnership: async () => state.ownsContainer,
  getFreightContainerId: async () => null,
}));

vi.mock("../server/routes/factory/helpers/_helpers", () => ({
  writeDaybookEntry: async (_tx: unknown, entry: unknown) => {
    state.daybook.push(entry);
  },
}));

import { registerFactoryFreightRoutes } from "../server/routes/factory/docs-users/freightRoutes";

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = { userId: 1, currentCompanyId: 7, factoryCompanyId: 7 } as unknown as typeof req.session;
    next();
  });
  registerFactoryFreightRoutes(app);
  return app;
}

describe("DELETE /api/factory/containers/:containerId/freight/:freightId", () => {
  beforeEach(() => {
    state.deletedTables = [];
    state.freightRow = null;
    state.ownsContainer = true;
    state.daybook = [];
    state.committed = false;
  });

  it("deletes no payments when the freight id belongs to another company", async () => {
    state.freightRow = null; // the company-scoped freight delete matches nothing
    const response = await request(buildApp()).delete("/api/factory/containers/3/freight/99");
    expect(response.status).toBe(404);
    expect(state.deletedTables).toEqual(["container_freight"]);
    expect(state.daybook).toHaveLength(0);
  });

  it("refuses a container the company does not own", async () => {
    state.ownsContainer = false;
    const response = await request(buildApp()).delete("/api/factory/containers/3/freight/99");
    expect(response.status).toBe(403);
    expect(state.deletedTables).toEqual([]);
  });

  it("deletes the freight, its payments and writes the daybook in one transaction", async () => {
    state.freightRow = { id: 99, companyId: 7, containerId: 3, currency: "USD", freightAmount: "150.00" };
    const response = await request(buildApp()).delete("/api/factory/containers/3/freight/99");
    expect(response.status).toBe(200);
    expect(state.deletedTables).toEqual(["container_freight", "container_freight_payments"]);
    expect(state.daybook).toHaveLength(1);
    expect(state.committed).toBe(true);
  });
});
