/**
 * The Factory bilingual write middleware runs an Arabic-name follow-up after a
 * Factory write has already committed. Whatever that follow-up does, the
 * client must receive the write's own status and body: reporting a saved
 * change as failed invites a second submission of something that exists.
 */
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const snapshots = vi.hoisted(() => ({
  propagate: vi.fn(async (_companyId: number, _productId: number) => undefined),
  scoped: vi.fn(async () => undefined),
  backfill: vi.fn(async () => undefined),
}));
vi.mock("../server/services/bilingual-snapshot/factoryBilingualSnapshotService", () => ({
  applyFactoryBilingualSnapshotBackfill: snapshots.backfill,
  applyFactoryBilingualSnapshotBackfillForScope: snapshots.scoped,
  buildFactoryBilingualSnapshotPlan: vi.fn(),
  propagateFactoryArabicCatalogChange: snapshots.propagate,
}));

import { registerFactoryBilingualSnapshotRoutes } from "../server/routes/factory/bilingual-snapshot/factoryBilingualSnapshotRoutes";

function app() {
  const server = express();
  server.use(express.json());
  server.use((req, _res, next) => {
    (req as { session: unknown }).session = { factoryCompanyId: 7 };
    next();
  });
  registerFactoryBilingualSnapshotRoutes(server);
  server.patch("/api/factory/bale-products/:id", (req, res) => {
    res.status(200).json({ id: Number(req.params.id), name: req.body.name });
  });
  server.post("/api/factory/customer-orders", (_req, res) => {
    res.status(201).json({ id: 31 });
  });
  server.post("/api/factory/bales", (_req, res) => {
    res.status(422).json({ message: "Reference already used" });
  });
  return server;
}

beforeEach(() => {
  for (const fn of Object.values(snapshots)) fn.mockReset().mockResolvedValue(undefined);
});

describe("Factory bilingual write middleware", () => {
  it("answers with the write's own result after a successful Arabic-name follow-up", async () => {
    const res = await request(app()).patch("/api/factory/bale-products/5").send({ name: "Jeans A" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 5, name: "Jeans A" });
    expect(snapshots.propagate).toHaveBeenCalledWith(7, 5);
  });

  it("still reports a saved product edit as saved when the follow-up fails", async () => {
    snapshots.propagate.mockRejectedValueOnce(
      new Error("Failed query", { cause: new Error("Loading bale records are locked") })
    );
    const res = await request(app()).patch("/api/factory/bale-products/5").send({ name: "Jeans A" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 5, name: "Jeans A" });
  });

  it("still reports a created record as created when the follow-up fails", async () => {
    snapshots.scoped.mockRejectedValue(new Error("snapshot failed"));
    snapshots.backfill.mockRejectedValue(new Error("snapshot failed"));
    const res = await request(app()).post("/api/factory/customer-orders").send({});
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 31 });
  });

  it("leaves a refused write untouched and runs no follow-up", async () => {
    const res = await request(app()).post("/api/factory/bales").send({});
    expect(res.status).toBe(422);
    expect(res.body).toEqual({ message: "Reference already used" });
    expect(snapshots.propagate).not.toHaveBeenCalled();
    expect(snapshots.scoped).not.toHaveBeenCalled();
    expect(snapshots.backfill).not.toHaveBeenCalled();
  });
});
