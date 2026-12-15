import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../services/security/databaseScopeRuntimeContext";
import { catalogCompany, catalogPhotoId } from "../services/retail/catalogLink";
import { readCatalog, readPhoto } from "../services/retail/sharedRetailCatalogRead";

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
          const photo = await readPhoto(companyId, variant);
          if (!photo) return res.sendStatus(404);
          return res.type(photo.type).send(photo.bytes);
        }
        const rows = await readCatalog(companyId, null);
        return res.json(
          rows.map(({ variant, name, category, color, size, photo, available }) => ({
            variant,
            name,
            category,
            color,
            size,
            available,
            hasPhoto: Boolean(catalogPhotoId(photo)),
          }))
        );
      } catch {
        return res.sendStatus(503);
      }
    });
  });
}
