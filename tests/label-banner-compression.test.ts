import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { losslessBannerForDelivery } from "../server/routes/factory/label-banners/labelBannerCompression";

describe("lossless banner transport", () => {
  it("reduces large uncompressed artwork without altering dimensions or pixels", async () => {
    const png = await sharp({ create: { width: 512, height: 512, channels: 3, background: "#b8860b" } })
      .png({ compressionLevel: 0 })
      .toBuffer();
    const image = { mimeType: "image/png", buffer: png };
    const delivery = await losslessBannerForDelivery(image, "company-1-gold-v1");
    expect(delivery.mimeType).toBe("image/webp");
    expect(delivery.buffer.length).toBeLessThan(png.length * 0.15);
    const original = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    const optimized = await sharp(delivery.buffer).raw().toBuffer({ resolveWithObject: true });
    expect(optimized.info).toMatchObject({ width: original.info.width, height: original.info.height });
    expect(optimized.data.equals(original.data)).toBe(true);
    expect(await losslessBannerForDelivery(image, "company-1-gold-v1")).toEqual(delivery);
  });

  it("preserves unsupported or invalid bytes and does not share a company's image", async () => {
    const invalid = { mimeType: "image/png", buffer: Buffer.alloc(100_000, 7) };
    expect(await losslessBannerForDelivery(invalid, "company-2-gold-v1")).toBe(invalid);
    const small = { mimeType: "image/jpeg", buffer: Buffer.from("small") };
    expect(await losslessBannerForDelivery(small, "company-2-green-v1")).toBe(small);
  });
});
