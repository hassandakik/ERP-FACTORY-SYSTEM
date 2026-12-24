// A saved sale as the server answers it, for the receipt dialog.
type InvoiceSaleItem = {
  stockItemName?: string;
  quantity?: string | number;
  rate?: string | number;
  rateUSD?: string | number;
  originalCurrencyRate?: string | number;
  configuredPrice?: string | number;
};

export type InvoiceSale = {
  saleDate?: string;
  isCreditSale?: boolean;
  customer?: { name?: string } | null;
  items?: InvoiceSaleItem[];
  nativeZmwTotal?: string;
  location?: { id?: number; whatsappGroupChatId?: unknown };
  voucher?: {
    id?: number;
    voucherNumber?: string;
    customerId?: number;
    exchangeRate?: string | number;
    currency?: string | null;
    description?: string | null;
  };
};
