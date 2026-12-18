import type { Pool } from "pg";
import { catalogPhotoId } from "./catalogLink";
import { rasterSize } from "./retailMediaResponse";

type PhotoRow = { category: string; color: string; size: string; quantity: string; photo: string | null };
const safeLabel = (value: string) => value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").trim().slice(0, 48);

/** Only load first catalog photos owned by the same company; never fetch arbitrary URLs. */
export async function buildOrderPhotoSheet(pool: Pool, company: number, orderId: string): Promise<Buffer | null> {
  const { rows } = await pool.query<PhotoRow>(
    `SELECT COALESCE(NULLIF(p.category,''),p.name) AS category,v.color,v.size,
       sum(a.quantity) AS quantity, COALESCE(v.image_urls->>0,p.image_urls->>0) AS photo
       FROM retail_online_allocations a
       JOIN retail_product_variants v ON v.id=a.variant_id AND v.company_id=a.company_id
       JOIN retail_products p ON p.id=v.product_id AND p.company_id=v.company_id
       WHERE a.company_id=$1 AND a.order_id=$2 GROUP BY v.id,p.id ORDER BY v.id LIMIT 100`,
    [company, orderId]
  );
  if (!rows.some(row => catalogPhotoId(row.photo))) return null;
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const cols = rows.length === 1 ? 1 : Math.min(5, rows.length);
  const width = rows.length === 1 ? 480 : 260;
  const height = rows.length === 1 ? 550 : 310;
  const canvas = createCanvas(cols * width, Math.ceil(rows.length / cols) * height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let photos = 0;
  for (const [i, row] of rows.entries()) {
    const x = (i % cols) * width, y = Math.floor(i / cols) * height;
    const photoHeight = height - 90;
    const id = catalogPhotoId(row.photo);
    let drawn = false;
    if (id) {
      try {
        const { rows: files } = await pool.query<{ file_type: string; file_data: string }>(
          `SELECT file_type,file_data FROM stored_files WHERE company_id=$1 AND id=$2
             AND file_type IN ('image/jpeg','image/png','image/webp') AND length(file_data)<=14000000`,
          [company, id]
        );
        const file = files[0];
        if (file) {
          const bytes = Buffer.from(file.file_data, "base64");
          const size = rasterSize(bytes, file.file_type);
          if (bytes.length <= 10 * 1024 * 1024 && size && size[0] > 0 && size[1] > 0 && size[0] * size[1] <= 16_000_000) {
            const image = await loadImage(bytes);
            if (image.width > 0 && image.height > 0 && image.width * image.height <= 16_000_000) {
              const scale = Math.min((width - 16) / image.width, photoHeight / image.height);
              ctx.drawImage(image, x + (width - image.width * scale) / 2, y + (photoHeight - image.height * scale) / 2, image.width * scale, image.height * scale);
              drawn = true;
              photos++;
            }
          }
        }
      } catch {
        // A missing or broken photo must not prevent staff receiving the order.
      }
    }
    ctx.fillStyle = "#202124";
    ctx.font = "16px sans-serif";
    if (!drawn) ctx.fillText("Photo unavailable", x + 12, y + photoHeight / 2, width - 24);
    ctx.fillText(safeLabel(row.category), x + 12, y + photoHeight + 22, width - 24);
    ctx.fillText(safeLabel(row.color) + " / " + safeLabel(row.size), x + 12, y + photoHeight + 44, width - 24);
    ctx.fillText("Qty " + row.quantity, x + 12, y + photoHeight + 66, width - 24);
    ctx.strokeStyle = "#dddddd";
    ctx.strokeRect(x + 1, y + 1, width - 2, height - 2);
  }
  if (!photos) return null;
  const jpg = await canvas.encode("jpeg", 75);
  return jpg.length <= 5 * 1024 * 1024 ? jpg : null;
}
