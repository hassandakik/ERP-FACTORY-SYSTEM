import type { Express } from "express";
import { rateLimit } from "express-rate-limit";
import { and, eq } from "drizzle-orm";
import { storedFiles } from "@shared/schema";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../services/security/databaseScopeRuntimeContext";
import { db, pool } from "../db";
import { catalogCompany, catalogPhotoId } from "../services/retail/catalogLink";
import { retailMediaThumbnail } from "../services/retail/retailMediaResponse";

interface CatalogRow {
  variant: number;
  name: string;
  category: string | null;
  color: string;
  size: string;
  photo: string | null;
  available: boolean;
}

// Both list and photo reads resolve current membership. A visitor can never request
// a stored file ID directly, even with a valid company link.
async function readCatalog(companyId: number, variant: number | null) {
  const result = await pool.query<CatalogRow>(
    `SELECT v.id AS variant, p.name, p.category, v.color, v.size,
            COALESCE(v.image_urls->>0, p.image_urls->>0) AS photo,
            COALESCE(SUM(i.quantity) FILTER (WHERE l.active), 0) > 0 AS available
       FROM retail_products p
       JOIN companies c ON c.id = p.company_id AND c.active AND c.company_type = 'retail'
       JOIN retail_product_variants v ON v.company_id = p.company_id AND v.product_id = p.id
       LEFT JOIN retail_variant_inventory i ON i.company_id = p.company_id AND i.variant_id = v.id
       LEFT JOIN locations l ON l.company_id = p.company_id AND l.id = i.location_id
      WHERE p.company_id = $1 AND p.active AND v.active AND ($2::int IS NULL OR v.id = $2)
      GROUP BY p.id, v.id
      ORDER BY p.id DESC, v.id DESC`,
    [companyId, variant]
  );
  return result.rows;
}

async function readPhoto(companyId: number, variant: number) {
  const [row] = await readCatalog(companyId, variant);
  const id = catalogPhotoId(row?.photo);
  if (!id) return null;
  const [file] = await db.select({ type: storedFiles.fileType, data: storedFiles.fileData })
    .from(storedFiles)
    .where(and(eq(storedFiles.companyId, companyId), eq(storedFiles.id, id)))
    .limit(1);
  if (!file?.type || !/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return null;
  return retailMediaThumbnail(Buffer.from(file.data, "base64"), file.type);
}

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
        return res.json(rows.map(({ variant, name, category, color, size, photo, available }) => ({
          variant, name, category, color, size, available, hasPhoto: Boolean(catalogPhotoId(photo)),
        })));
      } catch {
        return res.sendStatus(503);
      }
    });
  });
}
