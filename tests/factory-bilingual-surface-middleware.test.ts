/**
 * The Factory bilingual surface middleware, exercised through Express: it
 * localizes successful JSON from Factory read surfaces on both the /api/factory
 * and legacy /api mounts, uses the Factory company before the legacy selected
 * company, takes the language from ?lang=, the header or the preference
 * cookie, keeps backup/offline/prepare payload fields additive, and leaves
 * writes, ?legacy=1, other paths and error responses alone.
 */
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const resolver = vi.hoisted(() => ({
  resolve: vi.fn(async (companyId: number, payload: unknown, language: string, options: unknown) => ({
    localized: { companyId, language, options },
    payload,
  })),
}));
vi.mock("../server/services/factoryBilingualSurfaceResolver", () => ({
  resolveFactoryBilingualSurfacePayload: resolver.resolve,
}));

import { registerFactoryBilingualSurfaceRoutes } from "../server/routes/factory/bilingual-snapshot/factoryBilingualSurfaceRoutes";

type Session = { factoryCompanyId?: number; currentCompanyId?: number };

function app(session: Session) {
  const server = express();
  server.use((req, _res, next) => {
    (req as unknown as { session: Session }).session = session;
    next();
  });
  registerFactoryBilingualSurfaceRoutes(server);
  server.get(/.*/, (req, res) => {
    if (req.query.fail) return res.status(404).json({ message: "missing" });
    res.json({ path: req.path });
  });
  server.post(/.*/, (req, res) => res.json({ path: req.path }));
  return server;
}

beforeEach(() => resolver.resolve.mockClear());

describe("Factory bilingual surface middleware", () => {
  it("localizes every Factory read surface with the Factory company and requested language", async () => {
    const server = app({ factoryCompanyId: 7, currentCompanyId: 8 });
    for (const surface of [
      "bales",
      "barcode/HMD1",
      "stock-entry",
      "location-inventory",
      "customer-proformas",
      "customer-orders/12",
      "invoice-loading",
      "dispatch",
      "stock-allocation",
      "factory-pos/items",
      "bale-transfers",
      "bale-ledger",
      "container-loading",
    ]) {
      const res = await request(server).get(`/api/factory/${surface}?lang=ar`);
      expect(res.body.localized, surface).toEqual({
        companyId: 7,
        language: "ar",
        options: { mutateLegacyDisplayFields: true },
      });
    }
  });

  it("serves the legacy /api mount with the selected company and the header or cookie language", async () => {
    const server = app({ currentCompanyId: 8 });
    const byHeader = await request(server).get("/api/bales").set("x-factory-catalog-language", "fr");
    expect(byHeader.body.localized).toMatchObject({ companyId: 8, language: "fr" });
    const byCookie = await request(server)
      .get("/api/stock-entry")
      .set("Cookie", "other=1; factory_catalog_language=ar");
    expect(byCookie.body.localized).toMatchObject({ companyId: 8, language: "ar" });
    const fallback = await request(server).get("/api/bales?lang=xx");
    expect(fallback.body.localized).toMatchObject({ language: "en" });
  });

  it("keeps preservation payloads additive", async () => {
    const server = app({ factoryCompanyId: 7 });
    for (const surface of ["backup", "offline/bales", "prepare"]) {
      const res = await request(server).get(`/api/factory/${surface}`);
      expect(res.body.localized.options, surface).toEqual({ mutateLegacyDisplayFields: false });
    }
  });

  it("leaves writes, legacy reads, other paths, errors and company-less sessions untouched", async () => {
    const server = app({ factoryCompanyId: 7 });
    expect((await request(server).post("/api/factory/bales")).body).toEqual({ path: "/api/factory/bales" });
    expect((await request(server).get("/api/factory/bales?legacy=1")).body.localized).toBeUndefined();
    expect((await request(server).get("/api/factory/settings")).body.localized).toBeUndefined();
    const failed = await request(server).get("/api/factory/bales?fail=1");
    expect([failed.status, failed.body]).toEqual([404, { message: "missing" }]);
    expect((await request(app({})).get("/api/factory/bales")).body.localized).toBeUndefined();
    expect(resolver.resolve).not.toHaveBeenCalled();
  });
});
