// Extracted from ./InvoiceTemplate.tsx
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import Decimal from "decimal.js";

export type InvoiceSaleItem = {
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

export function InvoiceTemplateSection2({
  savedSale,
  fmtPrint,
  hasLockedZmw,
  nativeUnits,
  displaySaleMoney,
  nativeLineAmount,
  fmtPrintCurrency,
}: {
  savedSale: InvoiceSale | null | undefined;
  fmtPrint: (val: number | string | null | undefined, prefix?: string) => string;
  hasLockedZmw: boolean;
  nativeUnits: Decimal[];
  displaySaleMoney: (usd: number) => string;
  nativeLineAmount: (item: InvoiceSaleItem, idx: number) => Decimal;
  fmtPrintCurrency: (val: number | string | null | undefined) => string;
}) {
  return (
    <tbody>
      {(savedSale?.items ?? []).map((item: InvoiceSaleItem, idx: number) => {
        const itemRateUSD = parseFloat(String(item.rateUSD ?? item.rate ?? 0));
        const itemAmountUSD = parseFloat(String(item.quantity ?? 0)) * itemRateUSD;
        const configuredPrice = parseFloat(String(item.configuredPrice || "0"));
        const plPerBale = itemRateUSD - configuredPrice;
        const totalPL = plPerBale * parseFloat(String(item.quantity ?? 0));
        const plBaleColor = plPerBale > 0 ? "#0a7e1f" : plPerBale < 0 ? "#c2272d" : undefined;
        const totalPLColor = totalPL > 0 ? "#0a7e1f" : totalPL < 0 ? "#c2272d" : undefined;
        return (
          <tr key={idx} style={{ backgroundColor: "#ffffff" }}>
            <td
              style={{
                padding: "4px 6px",
                verticalAlign: "middle",
                wordBreak: "break-word",
                fontWeight: "600",
                border: "1px solid #bbb",
              }}
            >
              {item.stockItemName}
            </td>
            <td
              style={{
                textAlign: "center",
                padding: "4px 6px",
                verticalAlign: "middle",
                fontWeight: "600",
                border: "1px solid #bbb",
              }}
            >
              {fmtPrint(parseFloat(String(item.quantity ?? 0)))}
            </td>
            <td
              style={{
                textAlign: "center",
                padding: "4px 6px",
                verticalAlign: "middle",
                fontWeight: "600",
                border: "1px solid #bbb",
              }}
            >
              {hasLockedZmw
                ? formatMoneyDisplay(nativeUnits[idx].toNumber(), { currency: "ZMW" })
                : displaySaleMoney(itemRateUSD)}
            </td>
            <td
              style={{
                textAlign: "center",
                padding: "4px 6px",
                verticalAlign: "middle",
                fontWeight: "600",
                border: "1px solid #bbb",
              }}
            >
              {hasLockedZmw
                ? formatMoneyDisplay(nativeLineAmount(item, idx).toNumber(), { currency: "ZMW" })
                : displaySaleMoney(itemAmountUSD)}
            </td>
            <td
              style={{
                textAlign: "center",
                padding: "4px 6px",
                verticalAlign: "middle",
                fontWeight: "600",
                border: "1px solid #bbb",
              }}
            >
              {fmtPrintCurrency(configuredPrice)}
            </td>
            <td
              style={{
                textAlign: "center",
                padding: "4px 6px",
                verticalAlign: "middle",
                fontWeight: "600",
                border: "1px solid #bbb",
                color: plBaleColor,
              }}
            >
              {fmtPrint(plPerBale, "$")}
            </td>
            <td
              style={{
                textAlign: "center",
                padding: "4px 6px",
                verticalAlign: "middle",
                fontWeight: "600",
                border: "1px solid #bbb",
                color: totalPLColor,
              }}
            >
              {fmtPrint(totalPL, "$")}
            </td>
          </tr>
        );
      })}
    </tbody>
  );
}
