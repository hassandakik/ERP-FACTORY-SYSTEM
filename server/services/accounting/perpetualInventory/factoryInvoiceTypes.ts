// Extracted from ./factoryInvoice.ts
export interface UnpostedFactoryInvoice {
  orderId: number;
  invoiceNumber: string;
  invoiceDate: string;
  currency: string;
  grandTotal: string;
  reason: string;
}
