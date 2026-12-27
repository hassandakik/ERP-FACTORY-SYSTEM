// Extracted from ./update.ts to keep that module under the source-size cap.
import type { Request, Response } from "express";
import { parseId } from "../../../lib/parseId";
import { db } from "../../../db";
import { factoryMixBatches, factoryMixBatchSources } from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import {
  MixEditRequestError,
  parseMixEditSelection,
  sameMixEditSources,
} from "../../../services/factory/mixBatchEditRequest";
import { prepareMixSourceEditReview } from "../../../services/factory/mix-batch-edit-review/mixBatchEditReview";
import { getSessionUserId } from "../../../lib/requestContext";
import { defined } from "@shared/defined";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import {
  mixMetadataPatch,
  updateMixMetadataTx,
  validateMixText,
  validateMixDate,
} from "../../../services/factory/mix-batches/prepareMixBatchUpdate";

export async function prepareMixBatchUpdate(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const id = parseId(req.params.id);

  if (id === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  const { name, notes, batchDate, hasSourceUpdate, parsedSources, reason } = readMixEdit(req);
  let identicalSources = false;
  if (parsedSources) {
    const [existing] = await db
      .select()
      .from(factoryMixBatches)
      .where(
        and(
          eq(factoryMixBatches.id, id),
          eq(factoryMixBatches.companyId, companyId),
          isNull(factoryMixBatches.deletedAt)
        )
      );
    if (!existing) return { done: true as const, value: res.status(404).json({ message: "Mix batch not found" }) };
    const prior = await db.select().from(factoryMixBatchSources).where(eq(factoryMixBatchSources.mixBatchId, id));
    identicalSources = sameMixEditSources(prior, parsedSources);
    if (req.body.sourceEditPreview === true) {
      const preview = await prepareMixSourceEditReview(db, {
        companyId,
        batch: existing,
        oldSources: prior,
        proposed: parsedSources,
        reason,
        opts: {
          proposedBatchDate: batchDate,
        },
      });
      res.set("Cache-Control", "private, no-store");
      return { done: true as const, value: res.json({ ...preview, previewOnly: true, batchCode: existing.batchCode }) };
    }
  }
  const hasMixBatchFound = () => !hasSourceUpdate || identicalSources;
  if (hasMixBatchFound()) {
    const [batch] = await db
      .select()
      .from(factoryMixBatches)
      .where(and(eq(factoryMixBatches.id, id), eq(factoryMixBatches.companyId, companyId)));
    if (!batch || batch.deletedAt)
      return { done: true as const, value: res.status(404).json({ message: "Mix batch not found" }) };
    const updates = mixMetadataPatch(name, notes, batchDate);
    if (Object.keys(updates).length === 0) return { done: true as const, value: res.json(batch) };
    // Phase 21 (B): the write and its audit commit together.
    const updated = await db.transaction((tx) =>
      updateMixMetadataTx(tx, batch, updates, {
        userId: getSessionUserId(req),
        username: req.session.username || getSessionUserId(req),
      })
    );

    return { done: true as const, value: res.json(updated) };
  }
  // Every real source edit requires a reviewed hash; validation is
  // repeated under transaction locks before any quantity changes.
  const sourceInputs = defined(parsedSources, "parsed mix-batch sources");
  const weightOf = (source: { weightKg: string }) => toMoney(source.weightKg);
  const ZERO = new MoneyDecimal(0);
  const hasMixEditReviewRequired = () =>
    req.body.confirmSourceEdit !== true || typeof req.body.sourceEditReviewHash !== "string";
  if (hasMixEditReviewRequired()) {
    return {
      done: true as const,
      value: res.status(409).json({
        code: "MIX_EDIT_REVIEW_REQUIRED",
        message: "Review the proposed source changes before applying them.",
      }),
    };
  }
  return { done: false as const, ZERO, batchDate, companyId, id, name, notes, reason, sourceInputs, weightOf };
}

function readMixEdit(req: Request) {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    throw new MixEditRequestError("An edit request body is required.");
  }
  const { name, notes, batchDate, supplierSources, batchSources } = req.body;
  validateMixText(name, notes);
  validateMixDate(batchDate);

  // Identical source weights are metadata-only, even if an older client
  // submits all its sources. Never silently reprice that historical batch.
  const hasSourceUpdate = supplierSources !== undefined || batchSources !== undefined;
  if (req.body.sourceEditPreview === true && !hasSourceUpdate) {
    throw new MixEditRequestError("A source-edit preview requires both source lists.");
  }
  const parsedSources = hasSourceUpdate ? parseMixEditSelection(req.body) : null;
  const reason = typeof req.body.sourceEditReason === "string" ? req.body.sourceEditReason.trim() : "";
  return { name, notes, batchDate, hasSourceUpdate, parsedSources, reason };
}
