import { createHash } from "node:crypto";
import { z } from "zod";
import { decimalUnits, formatDecimalUnits, type RefSacDraft, type RefSacReceipt } from "@shared/factoryRefSacContracts";
import { HttpError } from "../../../lib/httpError";

export function refSacGenerationRecordKey(masterId: number, requestId: string): string {
  return "REFSAC-GENERATION:" + masterId + ":" + requestId;
}

export function refSacGenerationDigest(sacks: readonly RefSacDraft[]): string {
  const canonical = sacks.map((sack) => [
    formatDecimalUnits(decimalUnits(sack.weightKg, 3), 3),
    formatDecimalUnits(decimalUnits(sack.sellingPrice, 2), 2),
  ]);
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

const receiptSchema = z.object({
  requestDigest: z.object({ new: z.string() }),
  items: z.object({ new: z.array(z.object({ referenceNumber: z.string().regex(/^REFSAC-[1-9]\d*$/) })).min(1) }),
});

export function decodeRefSacReceipt(changes: unknown, digest: string): RefSacReceipt {
  const result = receiptSchema.safeParse(changes);
  if (!result.success) throw new Error("Invalid REF SAC generation audit receipt");
  if (result.data.requestDigest.new !== digest) {
    throw new HttpError(
      409,
      "This batch request has already been used with different values. Check existing REF SACs before starting a new batch."
    );
  }
  const references = result.data.items.new.map((item) => item.referenceNumber);
  if (new Set(references).size !== references.length)
    throw new Error("Duplicate references in REF SAC generation receipt");
  return { references, createdCount: references.length, replayed: true };
}
