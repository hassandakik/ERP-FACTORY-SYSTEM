import { z } from "zod";

const uuid = z.string().uuid();
const line = z.object({
  stockItemId: z.number().int().positive(),
  stockItemName: z.string().max(2000),
  stockItemCode: z.string().max(1000),
  article: z.string().max(1000).optional(),
  price: z.string().max(100).optional(),
  qty: z.number().int().positive().max(999999999),
});
export const savedProforma = z
  .object({
    id: uuid,
    revision: uuid,
    updated: z.number().int().nonnegative(),
    name: z.string().max(100),
    customer: z.number().int().positive().optional(),
    destination: z.string().max(3000).optional(),
    lines: z.record(z.string().regex(/^[1-9]\d*$/), line),
  })
  .refine((d) => Object.entries(d.lines).every(([id, l]) => id === String(l.stockItemId)));
export type SavedProforma = z.infer<typeof savedProforma>;
const point = z.object({ x: z.number().finite(), y: z.number().finite() });
export const accountRequest = z.object({
  scope: z.string(),
  known: z.record(uuid, uuid),
  changes: z.array(z.object({ base: uuid.nullable(), draft: savedProforma })),
  deletes: z.record(uuid, uuid),
  position: z.object({ point: point.nullable(), initial: z.boolean() }).optional(),
});
export type AccountRequest = z.infer<typeof accountRequest>;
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
