/**
 * Types for the StockEntryHistory page.
 *
 * Extracted from StockEntryHistory.tsx during the Phase 4 god-file split.
 */

export interface GroupRow {
  canEditDate?: boolean;
  stockEntryDate: string;
  erpLocationId: number | null;
  locationName: string;
  workerId: number | null;
  workerName: string | null;
  productId: number | null;
  productName: string | null;
  articleCode: string | null;
  baleCount: number;
  totalWeight: string;
  avgWeight: string;
  firstFinalizedAt: string | null;
  lastFinalizedAt: string | null;
  bales: BaleDetail[];
}

export interface BaleDetail {
  id: number;
  referenceNumber: string;
  weightKg: string;
  status: string;
  finalizedAt: string | null;
  canEditDate?: boolean;
  stockEntryDate: string;
  locationName: string;
  workerId: number | null;
  workerName: string | null;
  productName: string | null;
  articleCode: string | null;
}

export interface StockEntryHistoryPage {
  items: GroupRow[];
  total: number;
  totalBales: number;
  totalWeight: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface StockEntryHistoryProps {
  onActiveDateChange?: (date: string | null) => void;
}
