import { z } from "zod";

const uuid = z.string().uuid();
const lineFields = {
  stockItemId: z.number().int().positive(),
  stockItemName: z.string().max(2000),
  stockItemCode: z.string().max(1000),
  article: z.string().max(1000).optional(),
  price: z.string().max(100).optional(),
  qty: z.number().int().positive().max(999999999),
};
const proformaFields = {
  id: uuid,
  revision: uuid,
  updated: z.number().int().nonnegative(),
  name: z.string().max(100),
  customer: z.number().int().positive().optional(),
  destination: z.string().max(3000).optional(),
};
const lineId = z.string().regex(/^[1-9]\d*$/);
const linesMatchTheirItem = (d: { lines: Record<string, { stockItemId: number }> }) =>
  Object.entries(d.lines).every(([id, l]) => id === String(l.stockItemId));
export const savedProforma = z
  .object({ ...proformaFields, lines: z.record(lineId, z.object(lineFields)) })
  .refine(linesMatchTheirItem);
export type SavedProforma = z.infer<typeof savedProforma>;
const pointFields = { x: z.number().finite(), y: z.number().finite() };
const point = z.object(pointFields);
const requestFields = { scope: z.string(), known: z.record(uuid, uuid), deletes: z.record(uuid, uuid) };
/** What a browser sends: fields an older saved draft still carries are dropped here. */
export const accountRequest = z.object({
  ...requestFields,
  changes: z.array(z.object({ base: uuid.nullable(), draft: savedProforma })),
  position: z.object({ point: point.nullable(), initial: z.boolean() }).optional(),
});
export type AccountRequest = z.infer<typeof accountRequest>;
/** What the server accepts: the same request, and nothing else. */
export const accountRequestBody = z.strictObject({
  ...requestFields,
  changes: z.array(
    z.strictObject({
      base: uuid.nullable(),
      draft: z
        .strictObject({ ...proformaFields, lines: z.record(lineId, z.strictObject(lineFields)) })
        .refine(linesMatchTheirItem),
    })
  ),
  position: z.strictObject({ point: z.strictObject(pointFields).nullable(), initial: z.boolean() }).optional(),
});
export const accountResponse = z.object({
  scope: z.string(),
  drafts: z.array(savedProforma),
  removed: z.array(uuid),
  position: point.nullable(),
});

// Old PCs can replay a request after a lost response. A revision also identifies its conflict copy.
export function mergeProformas(existing: SavedProforma[], request: AccountRequest) {
  const drafts = new Map(existing.map((d) => [d.id, d]));
  for (const [id, revision] of Object.entries(request.deletes)) {
    if (drafts.get(id)?.revision === revision) drafts.delete(id);
  }
  for (const { base, draft } of request.changes) {
    const current = drafts.get(draft.id);
    if (current?.revision === draft.revision || drafts.has(draft.revision)) continue;
    if ((current?.revision ?? null) === base) drafts.set(draft.id, draft);
    else drafts.set(draft.revision, { ...draft, id: draft.revision, name: ("Copy · " + draft.name).slice(0, 100) });
  }
  return drafts;
}
