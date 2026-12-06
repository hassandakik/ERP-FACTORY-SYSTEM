import type { FactoryTransferInput } from "@shared/factoryRefStockTransfer";
import type { FactoryLostBaleInput, FactoryLostBaleRow } from "@shared/factoryLostBales";

export const REF_TRANSFER_BASE = "/api/factory/ref-stock-transfers";
export type RefTransferOptions = { locations: { id: number; name: string }[]; businessDate: string };
export type RefTransferPreview = (
  { kind: "transfer"; input: FactoryTransferInput } | { kind: "lost"; input: FactoryLostBaleInput }
) & { rows: FactoryLostBaleRow[]; requestId: string };
export type ExportRows = (name: string, rows: FactoryLostBaleRow[]) => void;

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));
