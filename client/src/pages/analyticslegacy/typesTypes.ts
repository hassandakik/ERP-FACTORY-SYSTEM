// Extracted from ./types.ts

export interface ReportContainer {
  id: number;
  containerNumber: string;
  supplierId: number;
  supplierName: string;
  status: string;
  importDate: string | null;
  offloadDate: string | null;
  itemsTotal: string;
  chargesTotal: string;
  grandTotal: string;
  /** Charges added when the container was offloaded, excluding PO charges already in grandTotal. */
  offloadingCharges: string;
  linkedTrade?: boolean;
  /** Live voucher components for legacy offloads; recorded receipt charges for linked trades. */
  chargeBreakdown: {
    duties: string;
    officeCharges: string;
    transportFees: string;
    transferCharges: string;
    additionalCharges: string;
  };
  /** Complete landed amount: original container grand total + offloading charges. */
  totalContainerCost: string;
  companyId: number;
  companyName: string;
}

export interface NetProfitAccount {
  id: number;
  code: string;
  name: string;
  debit: number;
  credit: number;
  balance: number;
  parentId?: number;
}
