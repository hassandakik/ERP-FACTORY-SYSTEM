/** A product thumbnail is made once per version of its photo, never per view. */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { otherCompany } from "./helpers/voucherReadFixture";
import { readRetailThumbnail, storedFileVersion } from "../server/services/retail/retailThumbnailCache";
import { storedFiles } from "@shared/schema";
import { db } from "../server/db";
import { eq } from "drizzle-orm";

const photo = (color: string, width = 800) => {
  const canvas = createCanvas(width, 400);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, 400);
  return canvas.toBuffer("image/png");
};

it("reuses a thumbnail until its photo changes, and only for the photo's own company", () =>
  withFactoryWorld(async (w) => {
    await w.q("UPDATE companies SET company_type = 'retail' WHERE id = $1", [w.companyId]);
    const store = (companyId: number) =>
      w.one(
        "INSERT INTO stored_files (company_id, file_name, file_type, file_size, file_data) VALUES ($1,'p.png','image/png',1,$2) RETURNING id",
        [companyId, photo("#ff0000").toString("base64")]
      );
    const file = await store(w.companyId);
    const foreign = await store(await otherCompany(w));
    const row = async () => {
      const [found] = await db.select({ version: storedFileVersion }).from(storedFiles).where(eq(storedFiles.id, file));
      return { companyId: w.companyId, id: file, type: "image/png", version: found.version };
    };

    const [one, two] = await Promise.all([
      row().then((r) => readRetailThumbnail(r)),
      row().then((r) => readRetailThumbnail(r)),
    ]);
    expect(two).toBe(one);
    expect(await readRetailThumbnail(await row())).toBe(one);

    const url = (id: number) => `/api/retail/media/${id}?v=2&size=thumb`;
    const first = await w.agent.get(url(file)).expect(200);
    expect(first.headers["content-type"]).toBe("image/webp");
    expect(first.body).toEqual(one?.bytes);
    await w.agent.get(url(file)).set("If-None-Match", first.headers.etag).expect(304);
    await w.agent.get(url(foreign)).expect(404);

    await w.q("UPDATE stored_files SET file_data = $1 WHERE id = $2", [
      photo("#0000ff", 1600).toString("base64"),
      file,
    ]);
    const changed = await w.agent.get(url(file)).set("If-None-Match", first.headers.etag).expect(200);
    expect(changed.headers.etag).not.toBe(first.headers.etag);
    const image = await loadImage(changed.body);
    expect([image.width, image.height]).toEqual([320, 80]);

    await w.q("DELETE FROM stored_files WHERE id = $1", [file]);
    await w.agent.get(url(file)).expect(404);
  }));
