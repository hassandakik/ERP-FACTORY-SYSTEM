/**
 * The Factory bilingual write middleware runs an Arabic-name follow-up after a
 * Factory write has already committed. Whatever that follow-up does, the
 * client must receive the write's own status and body: reporting a saved
 * change as failed invites a second submission of something that exists.
 *
 * The follow-up runs against the real database. It is made to fail the way it
 * fails in production, with a statement the database refuses: here a product
 * id beyond the integer range.
 */
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerFactoryBilingualSnapshotRoutes } from "../server/routes/factory/bilingual-snapshot/factoryBilingualSnapshotRoutes";

const REFUSED_BY_DATABASE = 99_999_999_999;

function app() {
  const server = express();
  server.use(express.json());
  server.use((req, _res, next) => {
    (req as { session: unknown }).session = { factoryCompanyId: 1 };
    next();
  });
  registerFactoryBilingualSnapshotRoutes(server);
  server.patch("/api/factory/bale-products/:id", (req, res) => {
    res.status(200).json({ id: Number(req.params.id), name: req.body.name });
  });
  server.post("/api/factory/bale-products", (_req, res) => {
    res.status(422).json({ message: "Article code already used" });
  });
  return server;
}

describe("Factory bilingual write middleware", () => {
  it("answers with the write's own result after the Arabic-name follow-up", async () => {
    const res = await request(app()).patch("/api/factory/bale-products/987654").send({ name: "Jeans A" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 987654, name: "Jeans A" });
  });

  it("still reports a saved product edit as saved when the follow-up fails", async () => {
    const res = await request(app())
      .patch(`/api/factory/bale-products/${REFUSED_BY_DATABASE}`)
      .send({ name: "Jeans A" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: REFUSED_BY_DATABASE, name: "Jeans A" });
  });

  it("leaves a refused write untouched", async () => {
    const res = await request(app()).post("/api/factory/bale-products").send({});
    expect(res.status).toBe(422);
    expect(res.body).toEqual({ message: "Article code already used" });
  });
});
