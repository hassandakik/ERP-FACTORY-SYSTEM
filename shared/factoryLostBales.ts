import { z } from "zod";
import { MAX_FACTORY_TRANSFER_REFS, type FactoryTransferRow } from "./factoryRefStockTransfer";

export const LOST_BALE_STATUS = "LOST";
const id = z.number().int().positive();
export const factoryLostBaleInput = z.strictObject({
  expectedCompanyId: id,
  sourceLocationId: id.optional(),
  references: z.array(z.string().trim().min(1).max(100)).min(1).max(MAX_FACTORY_TRANSFER_REFS),
  notes: z.string().trim().max(500).optional(),
});
export const factoryLostBaleConfirm = factoryLostBaleInput.extend({ requestId: z.string().uuid() });
export const factoryBaleStockActionInput = z.strictObject({
  expectedCompanyId: id,
  baleId: id,
  reference: z.string().trim().min(1).max(100),
  expectedStatus: z.enum(["IN_STOCK", "LOST"]),
  sourceLocationId: id,
  destinationLocationId: id,
  requestId: z.string().uuid(),
  notes: z.string().trim().max(500).optional(),
});
export type FactoryLostBaleInput = z.infer<typeof factoryLostBaleInput>;
export type FactoryLostBaleConfirm = z.infer<typeof factoryLostBaleConfirm>;
export type FactoryBaleStockActionInput = z.infer<typeof factoryBaleStockActionInput>;

export interface FactoryLostBaleRow extends FactoryTransferRow {
  locationId?: number | null;
  locationName?: string | null;
  status?: string;
}
export interface FactoryLostBatchReceipt {
  voucherNumber: string;
  createdAt: string;
  createdBy: string;
  notes: string;
  items: FactoryLostBaleRow[];
}
export interface FactoryBaleStockActionResult {
  reference: string;
  status: "IN_STOCK";
  locationId: number;
  transferNumber?: string;
}
