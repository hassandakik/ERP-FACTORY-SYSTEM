import type { Express } from "express";
import { ZodError } from "zod";
import { pool } from "../db";
import { reserveOnlineOrder } from "../services/retail/onlineOrders";
import { catalogOrderingEnabled, publicCheckoutInput } from "../services/retail/catalogCheckout";
import { rateLimit } from "express-rate-limit";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../services/security/databaseScopeRuntimeContext";
import { catalogCompany } from "../services/retail/catalogLink";
import { readSharedRetailCatalog, readSharedRetailCatalogPhoto } from "../services/retail/sharedRetailCatalog";

export function registerSharedRetailCatalog(app: Express) {
  const limit = rateLimit({ windowMs: 60_000, limit: 180, legacyHeaders: false, standardHeaders: true });
  app.get("/shared-stock/data", limit, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    const companyId = catalogCompany(req.get("X-Catalog-Key") ?? "", process.env.SESSION_SECRET);
    if (!companyId) return res.sendStatus(403);
    return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), async () => {
      try {
        if (req.query.photo !== undefined) {
          const variant = Number(req.query.photo);
          if (!Number.isInteger(variant) || variant < 1 || variant > 2147483647) return res.sendStatus(404);
          const photo = await readSharedRetailCatalogPhoto(companyId, variant);
          if (!photo) return res.sendStatus(404);
          return res.type(photo.type).send(photo.bytes);
        }
        res.set("X-Catalog-Ordering", catalogOrderingEnabled(companyId) ? "enabled" : "disabled");
        return res.json(await readSharedRetailCatalog(companyId));
      } catch {
        return res.sendStatus(503);
      }
    });
  });
  const orderLimit = rateLimit({ windowMs: 60_000, limit: 12, legacyHeaders: false, standardHeaders: true });
  app.post("/shared-stock/data", orderLimit, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    const companyId = catalogCompany(req.get("X-Catalog-Key") ?? "", process.env.SESSION_SECRET);
    if (!companyId) return res.sendStatus(403);
    if (!catalogOrderingEnabled(companyId)) return res.sendStatus(404);
    if (!req.is("application/json")) return res.sendStatus(415);
    try {
      const input = publicCheckoutInput.parse(req.body);
      return await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(companyId), async () => {
        const receipt = await reserveOnlineOrder(pool, companyId, input);
        return res.status(200).json(receipt);
      });
    } catch (error) {
      if (error instanceof ZodError) return res.status(400).json({ code: "INVALID_ORDER" });
      if (
        error instanceof Error &&
        ["Insufficient available stock", "Pending order already exists", "Order request conflict"].includes(
          error.message
        )
      ) {
        return res.status(409).json({ code: "ORDER_CONFLICT", message: error.message });
      }
      return res.status(503).json({ code: "ORDER_UNAVAILABLE" });
    }
  });
}
