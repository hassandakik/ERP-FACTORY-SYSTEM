// Extracted from ./v5AllocationPaginationClient.ts
import type { PaginationEnvelope } from "./progressivePagination";

export const ENDPOINT = "/api/factory/v5/stock-allocation";
export const ROUTE = "/factory/stock-allocation-v5";
export const DEFAULT_LIMIT = 50;
export const MAX_ACTION_LIMIT = 250;
export const AUTOLOAD_THRESHOLD_PX = 600;

export interface V5AllocationRow {
  articleCode: string;
  productName: string;
  categoryName?: string;
  stockAvailable: number;
  /** Physical stock excluding every current customer order. Requested by Create Proforma. */
  currentStock?: number;
  totalLoaded: number;
  expectedToLoad: number;
  freeToPromise: number;
  totalKg: number;
  proformaDetails: Array<{
    proformaId: number;
    proformaName: string;
    customerId: number;
    customerName: string;
    lineQty: number;
    containerCount: number;
    totalExpected: number;
    containers: Array<{
      orderId: number;
      containerName: string;
      status: string;
      expectedQty: number;
      loadedQty: number;
      remainingQty: number;
    }>;
  }>;
  isGarbageOrWipers?: boolean;
}

export interface V5AllocationData extends PaginationEnvelope {
  rows: V5AllocationRow[];
  totals: {
    stockAvailable: number;
    totalLoaded: number;
    expectedToLoad: number;
    freeToPromise: number;
    totalKg: number;
    shortageCount: number;
  };
  productNames: Record<string, string>;
  hasNextPage?: boolean | null;
  hasPreviousPage?: boolean | null;
}

export interface PaginationMeta {
  key: string;
  page: number;
  limit: number;
  /** Null when the server did not report a row count for this filter. */
  total: number | null;
  /** Null when the server did not report a page count for this filter. */
  totalPages: number | null;
  loadedCount: number;
}
