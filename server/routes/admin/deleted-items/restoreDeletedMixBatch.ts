// Extracted from ./restore.ts

import type { Response } from "express";

import { restoreMixBatch } from "../../../services/admin/deleted-items/restoreMixBatch";

export async function restoreDeletedMixBatch(itemId: number, companyId: number, res: Response) {
  // Only exact, evidence-backed restoration is permitted. The old
  // restore updated every raw-stock row sharing a container and could
  // manufacture stock consumption a second time.
  const result = await restoreMixBatch({ itemId, companyId });
  if (result === "not-deleted") {
    return {
      done: true as const,
      value: res.status(409).json({ message: "Mix is not in Deleted Items or belongs to a different company." }),
    };
  }
  return { done: false as const };
}
