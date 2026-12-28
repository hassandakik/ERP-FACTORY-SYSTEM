import type { Request, Response } from "express";
import { labelBannerImageVersion, readLabelBannerImage } from "../../../services/factory/companyLabelColors";
import { losslessBannerForDelivery } from "./labelBannerCompression";
import { BANNER_REVALIDATE, decodeBannerDataUrl, labelBannerEtag } from "./labelBannersRoutesHelpers";

function sendNotModified(res: Response, etag: string) {
  res.setHeader("Cache-Control", BANNER_REVALIDATE);
  res.setHeader("ETag", etag);
  res.status(304).end();
}

function sendImage(res: Response, image: { mimeType: string; buffer: Buffer }, etag: string | null) {
  // The slug is mutable even when a caller supplies an old timestamp, so a
  // stored copy is only reused after the server confirms it is current.
  res.setHeader("Cache-Control", etag ? BANNER_REVALIDATE : "no-store");
  if (etag) res.setHeader("ETag", etag);
  res.setHeader("Content-Type", image.mimeType);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Length", image.buffer.length);
  res.end(image.buffer);
}

/**
 * Answers a banner request for one company colour: 304 when the caller's copy
 * is current (reading only the upload timestamp), otherwise the image with its
 * validator. Returns false, having sent nothing, when no banner is stored.
 */
export async function sendLabelBannerImage(req: Request, res: Response, companyId: number, slug: string) {
  const optimized = req.query.download !== "1" && (req.get("Accept") ?? "").includes("image/webp");
  res.vary("Accept");
  const deliveryTag = (tag: string | null) => (tag && optimized ? `W/"${tag.slice(1, -1)}-lossless-v1"` : tag);
  const current = deliveryTag(labelBannerEtag(companyId, slug, await labelBannerImageVersion(companyId, slug)));
  if (current && req.headers["if-none-match"] === current) {
    sendNotModified(res, current);
    return true;
  }
  const row = await readLabelBannerImage(companyId, slug);
  const image = decodeBannerDataUrl(row?.imageData);
  if (!image) return false;
  const tag = labelBannerEtag(companyId, slug, row?.imageUpdatedAt);
  sendImage(res, optimized && tag ? await losslessBannerForDelivery(image, tag) : image, deliveryTag(tag));
  return true;
}
