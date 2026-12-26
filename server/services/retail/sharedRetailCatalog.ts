import { sha256Hex } from "../../lib/sha256";
import { and, eq } from "drizzle-orm";
import { storedFiles } from "@shared/schema";
import { db, pool } from "../../db";
import { catalogPhotoId } from "./catalogLink";
import { readRetailThumbnail, storedFileVersion } from "./retailThumbnailCache";

interface CatalogRow {
  variant: number;
  name: string;
  category: string | null;
  color: string;
  size: string;
  photo: string | null;
  available_quantity: string;
}

// Both list and photo reads resolve current membership. A visitor can never request
// a stored file ID directly, even with a valid company link.
async function readCatalog(companyId: number, variant: number | null) {
  const result = await pool.query<CatalogRow>(
    `SELECT v.id AS variant, p.name, p.category, v.color, v.size,
            COALESCE(v.image_urls->>0, p.image_urls->>0) AS photo,
            COALESCE(SUM(GREATEST(0, FLOOR(i.quantity - COALESCE(h.reserved, 0)))) FILTER (WHERE l.active), 0)::text AS available_quantity
       FROM retail_products p
       JOIN companies c ON c.id = p.company_id AND c.active AND c.company_type = 'retail'
       JOIN retail_product_variants v ON v.company_id = p.company_id AND v.product_id = p.id
       LEFT JOIN retail_variant_inventory i ON i.company_id = p.company_id AND i.variant_id = v.id
       LEFT JOIN retail_active_holds h ON h.company_id = i.company_id AND h.variant_id = i.variant_id AND h.location_id = i.location_id
       LEFT JOIN locations l ON l.company_id = p.company_id AND l.id = i.location_id
      WHERE p.company_id = $1 AND p.active AND v.active AND ($2::int IS NULL OR v.id = $2)
      GROUP BY p.id, v.id
      ORDER BY p.id DESC, v.id DESC`,
    [companyId, variant]
  );
  return result.rows;
}

/** Only ordering-enabled catalogs expose reservable pieces; no prices, costs or location breakdowns. */
export async function readSharedRetailCatalog(companyId: number, exposeQuantity = false) {
  const rows = await readCatalog(companyId, null);
  return rows.map(({ variant, name, category, color, size, photo, available_quantity }) => {
    const quantity = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Number(available_quantity) || 0));
    const hasPhoto = Boolean(catalogPhotoId(photo));
    return {
      variant,
      name,
      category,
      color,
      size,
      available: quantity > 0,
      ...(exposeQuantity ? { availableQuantity: quantity } : {}),
      hasPhoto,
      ...(hasPhoto && photo ? { photoVersion: sha256Hex(photo).slice(0, 24) } : {}),
    };
  });
}

/** A thumbnail or zoom preview of a listed variant's first local image, or null when it has none. */
export async function readSharedRetailCatalogPhoto(companyId: number, variant: number, detail = false) {
  const [row] = await readCatalog(companyId, variant);
  const id = catalogPhotoId(row?.photo);
  if (!id) return null;
  const [file] = await db
    .select({ type: storedFiles.fileType, version: storedFileVersion })
    .from(storedFiles)
    .where(and(eq(storedFiles.companyId, companyId), eq(storedFiles.id, id)))
    .limit(1);
  if (!file?.type || !/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return null;
  return readRetailThumbnail({ companyId, id, type: file.type, version: file.version }, detail ? 1600 : undefined);
}
