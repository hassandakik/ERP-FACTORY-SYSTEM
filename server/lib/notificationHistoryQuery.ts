import { z } from "zod";

const pageInteger = (maximum: number) =>
  z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(maximum));

export const notificationHistoryQuery = z.strictObject({
  unread: z.enum(["true", "false"]).optional(),
  type: z.enum(["all", "loading", "invoice", "factory", "erp", "intercompany"]).optional(),
  limit: pageInteger(100)
    .refine((value) => value > 0)
    .optional(),
  beforeId: pageInteger(2147483647)
    .refine((value) => value > 0)
    .optional(),
  history: z.enum(["true"]).optional(),
});
