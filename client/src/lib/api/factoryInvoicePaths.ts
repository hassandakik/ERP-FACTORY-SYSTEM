const order = (orderId: number) => `/api/factory/customer-orders/${orderId}`;

/** The files a Factory invoice can be downloaded as. */
export const FACTORY_INVOICE_DOWNLOADS = {
  excel: (orderId: number) => `${order(orderId)}/export/excel`,
  excelNoCharges: (orderId: number) => `${order(orderId)}/export-excel?noCharges=1`,
  pdf: (orderId: number) => `${order(orderId)}/export-pdf`,
  pdfNoCharges: (orderId: number) => `${order(orderId)}/export-pdf?noCharges=1`,
  loadingStatus: (orderId: number) => `${order(orderId)}/loading-status-export`,
} as const;
