/**
 * Types for the AnalyticsLegacy page.
 *
 * Extracted from AnalyticsLegacy.tsx during the Phase 4 god-file split.
 */

import type { ReportContainer } from "./typesTypes";
export type { ReportContainer, NetProfitAccount } from "./typesTypes";

export // Type definitions
interface Account {
  id: string;
  accountId: number;
  type: string;
  code: string;
  name: string;
  classificationName?: string;
  accountType?: string;
  subType?: string;
  balance: number;
  balanceSide: string | null;
  active: boolean;
  parentId?: number;
  customerId?: number;
}

export interface LocationSales {
  locationId: number;
  locationName: string;
  locationCode: string;
  totalSales: number;
  totalTransactions: number;
  totalQuantity: number;
  nativeSales?: Partial<Record<"ZMW" | "CFA", { amount: string; usdCovered: string }>>;
  /** Frequency of uncovered USD transaction totals per target currency. */
  usdSales?: Record<"ZMW" | "CFA", Record<string, number>>;
  unresolvedLocalSales?: Partial<Record<"ZMW" | "CFA", number>>;
}

export interface FactoryPosCustomerSummary {
  customerId: number | null;
  customerName: string;
  sales: number;
  totalAmount: string;
  cashSales: string;
  creditSales: string;
  depositAmount: string;
}

export interface FactoryPosSummary {
  byCustomer?: FactoryPosCustomerSummary[];
  grand?: FactoryPosCustomerSummary;
}

export interface FactoryCustomerOrderInvoiceRow {
  orderId: number;
  invoiceNumber: string | null;
  containerNumber: string | null;
  destination: string | null;
  status: string;
  orderDate: string;
  totalBales: number;
  totalWeightKg: number;
  invoiceTotal: number;
}

export interface FactoryCustomerOrderCustomerRow {
  customerId: number | null;
  customerName: string;
  invoiceCount: number;
  totalBales: number;
  totalWeightKg: number;
  invoiceTotal: number;
  latestOrderDate: string;
  orders: FactoryCustomerOrderInvoiceRow[];
}

export interface FactoryCustomerOrderAnalytics {
  includeCharges: boolean;
  destinations: string[];
  summary: {
    totalOrders: number;
    uniqueCustomers: number;
    totalBales: number;
    totalWeightKg: number;
    totalInvoiceAmount: number;
  };
  rows: FactoryCustomerOrderCustomerRow[];
  pagination: {
    page: number;
    pageSize: number;
    totalRows: number;
    totalPages: number;
  };
}

export interface POSTransaction {
  id: number;
  voucherNumber: string;
  voucherDate: string;
  createdAt: string;
  description: string | null;
  customerName: string | null;
  cashAccountName: string | null;
  paymentAccountName?: string | null;
  currency?: string | null;
  exchangeRate?: string | null;
  nativeZmwTotal?: string | number | null;
  totalAmount: number;
  totalQuantity: number;
  itemCount: number;
  items: unknown[];
}

export interface ContainerData {
  containers: ReportContainer[];
  summary: {
    totalContainers: number;
    totalItemsTotal: number;
    totalChargesTotal: number;
    totalGrandTotal: number;
    totalOffloadingCharges: number;
    totalContainerCost: number;
  };
  filters: {
    startDate: string | null;
    endDate: string | null;
    supplierId: string | null;
    status: string | null;
  };
}
