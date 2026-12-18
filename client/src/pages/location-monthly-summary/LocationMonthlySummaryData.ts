// Extracted from ./useLocationMonthlySummaryState.ts
import { scopedHistoryViewState } from "@/hooks/use-history-view-state";

export const useView = scopedHistoryViewState("location-monthly");

export interface MonthlyData {
  month: number;
  monthName: string;
  openingQty: number;
  openingValue: number;
  openingRate: number;
  inwardQty: number;
  inwardValue: number;
  inwardRate: number;
  outwardQty: number;
  outwardValue: number;
  outwardRate: number;
  soldQty?: number;
  soldValue?: number;
  soldRate?: number;
  closingQty: number;
  closingValue: number;
  closingRate: number;
}

/** Transaction row from GET /api/locations/:id/stock-items/:id/monthly-detail. */
interface MonthlyDetailTx {
  type: string;
  date: string;
  reference: string;
  qty: number;
  rate: number;
  value: number;
}

/** Response of the monthly-detail drill-down endpoint. */
export interface MonthlyDetailResponse {
  inTransactions: MonthlyDetailTx[];
  outTransactions: MonthlyDetailTx[];
}

export interface LocationMonthlySummaryData {
  stockItem: {
    id: number;
    code: string;
    name: string;
    uom: string;
  };
  location?: {
    id: number;
    code: string;
    name: string;
  };
  year: number;
  monthlyData: MonthlyData[];
  grandTotal: {
    openingQty: number;
    openingValue: number;
    openingRate: number;
    inwardQty: number;
    inwardValue: number;
    inwardRate: number;
    outwardQty: number;
    outwardValue: number;
    outwardRate: number;
    soldQty?: number;
    soldValue?: number;
    soldRate?: number;
    closingQty: number;
    closingValue: number;
    closingRate: number;
  };
}
