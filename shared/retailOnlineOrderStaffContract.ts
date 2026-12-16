import { z } from "zod";

export const onlineOrderStatus = z.enum(["pending", "approved", "rejected", "cancelled", "expired", "completed"]);
export const staffOrderQuery = z.strictObject({
  status: z.enum(["all", ...onlineOrderStatus.options]).default("pending"),
  search: z.string().trim().max(120).default(""),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export const staffOrderDecision = z
  .strictObject({
    decision: z.enum(["approved", "rejected", "cancelled"]),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((input) => input.decision === "approved" || !!input.reason, { message: "A reason is required for release." });
export type StaffOrderQuery = z.infer<typeof staffOrderQuery>;
export type StaffOrderDecision = z.infer<typeof staffOrderDecision>;

export type StaffOrder = {
  id: string;
  customer_name: string;
  phone: string;
  area: string;
  fulfillment: "delivery" | "pickup";
  address: string | null;
  notes: string | null;
  status: z.infer<typeof onlineOrderStatus>;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  notification_state: "queued" | "sending" | "accepted" | "failed" | "uncertain" | "skipped" | "not_queued";
  notification_attempts: number;
  total_pieces: number;
  allocations: {
    variant_id: number;
    location_id: number;
    name: string;
    code: string;
    color: string;
    size: string;
    barcode: string;
    location: string;
    quantity: number;
  }[];
  fulfillments: { location_id: number; sale_id: number; actor_id: string; created_at: string }[];
  decisions: {
    actor_id: string;
    decision: string;
    previous_status: string;
    reason: string | null;
    created_at: string;
  }[];
};
export type StaffOrderPage = { orders: StaffOrder[]; hasMore: boolean };
