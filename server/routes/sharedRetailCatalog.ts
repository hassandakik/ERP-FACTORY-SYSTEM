import type { Express } from "express";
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
        return res.json(await readSharedRetailCatalog(companyId));
      } catch {
        return res.sendStatus(503);
      }
    });
  });
}
