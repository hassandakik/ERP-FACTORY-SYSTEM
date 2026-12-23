// Extracted from ./factoryStockAllocationV5PaginationRoutes.ts to keep that module under the source-size cap.

export const PAGE_SIZES = { defaultPageSize: 50, maxPageSize: 250 };


export const ACTIVE_ORDER_STATUSES = ["DRAFT", "LOADING", "PENDING_VERIFICATION", "VERIFIED", "FINALIZED"];

export function queryText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export interface PageRow {
  articleCode: string;
  productName: string;
  categoryName: string;
  stockAvailable: number;
  /** Physical stock excluding every current customer order. Requested by Create Proforma. */
  currentStock?: number;
  totalLoaded: number;
  expectedToLoad: number;
  freeToPromise: number;
  totalKg: number;
  isGarbageOrWipers: boolean;
  proformaDetails: ProformaDetail[];
}

interface ContainerDetail {
  orderId: number;
  containerName: string;
  status: string;
  expectedQty: number;
  loadedQty: number;
  remainingQty: number;
}

export interface ProformaDetail {
  proformaId: number;
  proformaName: string;
  customerId: number;
  customerName: string;
  lineQty: number;
  containerCount: number;
  totalExpected: number;
  containers: ContainerDetail[];
}
