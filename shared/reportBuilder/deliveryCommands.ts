import { z } from "zod";
import { isReportChatId } from "./chatIdentity";
const uuid = z.string().uuid();
const revision = z.string().datetime({ offset: true });
export const recipientIdsSchema = z
  .array(uuid)
  .min(1)
  .max(50)
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate recipients");
export const createRecipientSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    kind: z.enum(["individual", "group"]),
    chatId: z.string().refine(isReportChatId),
  })
  .strict()
  .refine((v) => v.chatId.endsWith(v.kind === "group" ? "@g.us" : "@c.us"), "Chat kind mismatch");
export const setRecipientEnabledSchema = z
  .object({ recipientId: uuid, expectedUpdatedAt: revision, enabled: z.boolean() })
  .strict();
export const listRecipientsSchema = z
  .object({ after: uuid.optional(), limit: z.number().int().min(1).max(100).default(50) })
  .strict();
export const setScheduleRecipientsSchema = z
  .object({
    templateId: uuid,
    scheduleId: uuid,
    expectedUpdatedAt: revision,
    recipientIds: z.union([recipientIdsSchema, z.tuple([])]),
  })
  .strict();
export const queueManualDeliverySchema = z.object({ runId: uuid, recipientIds: recipientIdsSchema }).strict();
export const retryDeliverySchema = z.object({ deliveryId: uuid, runId: uuid }).strict();
export const listDeliveriesSchema = z.object({ runId: uuid }).strict();
export const DELIVERY_LIMITS = {
  recipients: 50,
  leaseMs: 5 * 60 * 1000,
  maxAttempts: 3,
  batch: 20,
  retryDelayMs: 5 * 60 * 1000,
} as const;
export type DeliveryState = "queued" | "sending" | "accepted" | "delivered" | "failed" | "uncertain" | "blocked";
