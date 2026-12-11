import { z } from "zod";

export const MAX_FACTORY_TRANSFER_REFS = 5000;
export const factoryTransferRef = (value: string) => value.trim().toUpperCase();
export const factoryTransferScope = z.strictObject({ expectedCompanyId: z.number().int().positive() });
export const factoryTransferInput = factoryTransferScope.extend({
  sourceLocationId: z.number().int().positive(),
  destinationLocationId: z.number().int().positive(),
  references: z.array(z.string().trim().min(1).max(100)).min(1).max(MAX_FACTORY_TRANSFER_REFS),
  notes: z.string().trim().max(500).optional(),
});
export const factoryTransferConfirm = factoryTransferInput.extend({ requestId: z.string().uuid() });
export const factoryTransferReverse = factoryTransferScope.extend({ voucherNumber: z.string().max(80) });

export type FactoryTransferInput = z.infer<typeof factoryTransferInput>;
export type FactoryTransferConfirm = z.infer<typeof factoryTransferConfirm>;

export interface FactoryTransferRow {
  reference: string;
  baleId?: number;
  articleCode?: string | null;
  productName?: string | null;
  weightKg?: string;
  error?: string;
}

export interface FactoryTransferReceipt {
  voucherNumber: string;
  sourceLocationId: number;
  destinationLocationId: number;
  sourceLocationName: string;
  destinationLocationName: string;
  businessDate: string;
  createdAt: string;
  createdBy: string;
  notes: string;
  items: FactoryTransferRow[];
  reversed?: boolean;
  reversalOf?: string;
}

export function parseFactoryTransferColumn(text: string): string[] {
  const rows = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((line) => line.split(/\t|,|;/)[0]?.trim() ?? "");
  return rows
    .map((value) => value.replace(/^"(.*)"$/, "$1").trim())
    .filter((value) => value && !/^(ref(?:erence)?(?:[ _-]?(?:code|number|no))?|barcode)$/i.test(value));
}
