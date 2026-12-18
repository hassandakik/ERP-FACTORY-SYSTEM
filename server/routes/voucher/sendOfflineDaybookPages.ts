import { createHash } from "node:crypto";
import type { Response } from "express";

export const OFFLINE_DAYBOOK_MAX_ROWS = 5_000;

function offlineDaybookRow(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as { _type?: unknown; data?: unknown };
  if (!row.data || typeof row.data !== "object" || Array.isArray(row.data)) return null;
  const data = row.data as Record<string, unknown>;
  if (row._type === "voucher") {
    return {
      _type: "voucher",
      data: Object.fromEntries(
        ["id", "voucherNumber", "voucherDate", "voucherType", "description", "optional", "totalAmount", "currency", "locationName"]
          .filter((key) => data[key] !== undefined)
          .map((key) => [key, data[key]])
      ),
    };
  }
  if (row._type === "offload") {
    return {
      _type: "offload",
      data: Object.fromEntries(
        ["id", "containerNumber", "offloadedAt", "locationName", "suspended"]
          .filter((key) => data[key] !== undefined)
          .map((key) => [key, data[key]])
      ),
    };
  }
  return null;
}

export function sendOfflineDaybookPages(
  res: Response,
  companyId: number,
  pageSize: number,
  record: { total?: unknown; items?: unknown; summary?: unknown },
) {
  const total = Number(record.total ?? 0);
  if (!Number.isSafeInteger(total) || total < 0 || total > OFFLINE_DAYBOOK_MAX_ROWS)
    return res.status(413).json({ message: "Daybook scope exceeds the offline preparation limit" });
  const items = (Array.isArray(record.items) ? record.items : []).map(offlineDaybookRow);
  if (items.some((row) => row === null) || items.length !== total)
    return res.status(500).json({ message: "Daybook capture is incomplete" });
  const summary = record.summary ?? null;
  const capturedAt = new Date().toISOString();
  const revision = createHash("sha256")
    .update(JSON.stringify({ companyId, capturedAt, items, summary }))
    .digest("hex");
  const totalPages = Math.ceil(total / pageSize);
  const pages = Array.from({ length: Math.max(1, totalPages) }, (_, index) => ({
    page: index + 1,
    limit: pageSize,
    total,
    totalPages,
    summary,
    revision,
    items: items.slice(index * pageSize, (index + 1) * pageSize),
  }));
  return res.json({
    basisVersion: "offline-daybook-pages-v1",
    companyId,
    capturedAt,
    revision,
    complete: true,
    pages,
  });
}
