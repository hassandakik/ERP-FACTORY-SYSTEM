/**
 * Display models and pure presentation helpers for the Suppliers page.
 *
 * Extracted from Suppliers.tsx during the god-file split so the page stays
 * under the repository size limit. Nothing here touches React state or JSX.
 */

export interface SupplierWithStats {
  id: number;
  code: string;
  legalName: string;
  email: string;
  phone: string | null;
  address: string | null;
  taxId: string | null;
  paymentTerms: string | null;
  active: boolean;
  containerCount: number;
  balance: number;
  balancesByCurrency?: Record<string, { debit: number; credit: number; net: number }>;
  historicalBaseBalance?: number;
}

export interface SupplierLedgerRow {
  type: string;
  date: string | null;
  companyId: number | null;
  companyName: string;
  destinationCompanyId?: number | null;
  destinationCompanyName?: string | null;
  docNumber: string;
  voucherId: number | null;
  description: string;
  voucherType: string;
  debit: number;
  credit: number;
  balance: number;
  currency?: string | null;
  transactionCurrency?: string | null;
  transactionDebitAmount?: number | string | null;
  transactionCreditAmount?: number | string | null;
  debitAmount?: number | string | null;
  creditAmount?: number | string | null;
  baseDebitAmount?: number | string | null;
  baseCreditAmount?: number | string | null;
  historicalExchangeRate?: number | string | null;
  historicalBaseBalance?: number | string | null;
  currencyStatus?: string | null;
  containerNumber?: string | null;
  containerId?: number | null;
}

export interface SupplierPurchaseOrder {
  id: number;
  companyId: number;
  containerId: number | null;
  containerNumber: string | null;
  companyName: string;
  destinationCompanyId?: number | null;
  destinationCompanyName?: string | null;
  importDate: string | null;
  createdAt: string;
  itemsTotal: number | string | null;
  freight: number | string | null;
  surcharge: number | string | null;
  fumigation: number | string | null;
  documentCharges: number | string | null;
  discount: number | string | null;
  otherCharges: number | string | null;
}

export const isPaymentRow = (t: SupplierLedgerRow) =>
  t.debit > 0 || t.voucherType === "Payment" || t.voucherType === "Receipt";
