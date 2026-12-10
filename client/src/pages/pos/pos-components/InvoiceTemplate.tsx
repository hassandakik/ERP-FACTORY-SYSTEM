import { formatNumber } from "@/lib/formatNumber";
import { formatMoneyDisplay } from "@/lib/moneyDisplay";
import { SafeStyle } from "@/components/SafeStyle";
import { getPosInvoiceNativeZmwTotal, getPosInvoiceNativeZmwUnits } from "./posInvoiceZmwTotals";
import Decimal from "decimal.js";
import { InvoiceItemsHeader } from "./InvoiceItemsHeader";
import { InvoiceItemsBody, type InvoiceSaleItem, type InvoiceSale } from "./InvoiceItemsBody";
export type { InvoiceSaleItem, InvoiceSale } from "./InvoiceItemsBody";
import { InvoiceItemsFooter } from "./InvoiceItemsFooter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export interface InvoiceTemplateProps {
  printRef: React.RefObject<HTMLDivElement | null>;
  savedSale: InvoiceSale | null | undefined;
  printUserName: string;
  selectedCompany: { name?: string | null } | null | undefined;
  exchangeRate: number | null;
  fmtPrint: (val: number | string | null | undefined, prefix?: string) => string;
  fmtPrintCurrency: (val: number | string | null | undefined) => string;
}

export function InvoiceTemplate({
  printRef,
  savedSale,
  printUserName,
  selectedCompany,
  exchangeRate,
  fmtPrint,
  fmtPrintCurrency,
}: InvoiceTemplateProps) {
  const { t, tNode } = useModuleTranslation(posCatalog);

  // Reprints must use the voucher's original currency and locked rate. Only
  // ZMW local-currency invoices are rendered in Kwacha; legacy Mali layout
  // remains unchanged.
  const lockedRate = Number(savedSale?.voucher?.exchangeRate);
  const hasLockedZmw = savedSale?.voucher?.currency === "ZMW" && Number.isFinite(lockedRate) && lockedRate > 0;
  const displaySaleMoney = (usd: number) =>
    hasLockedZmw ? formatMoneyDisplay(usd * lockedRate, { currency: "ZMW" }) : fmtPrintCurrency(usd);
  const nativeUnits = getPosInvoiceNativeZmwUnits(
    savedSale?.items,
    savedSale?.nativeZmwTotal,
    lockedRate,
    hasLockedZmw
  );
  const nativeLineAmount = (item: InvoiceSaleItem, idx: number) =>
    nativeUnits[idx].times(new Decimal(String(item.quantity ?? 0))).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const nativeInvoiceTotal = getPosInvoiceNativeZmwTotal(
    savedSale?.items,
    savedSale?.nativeZmwTotal,
    lockedRate,
    hasLockedZmw
  );
  const baseInvoiceTotal = (savedSale?.items ?? []).reduce((sum, item) => {
    const rateUSD = Number(item.rateUSD ?? item.rate ?? 0);
    return sum + Number(item.quantity ?? 0) * rateUSD;
  }, 0);
  const formattedInvoiceTotal =
    hasLockedZmw && nativeInvoiceTotal !== undefined
      ? formatMoneyDisplay(Number(nativeInvoiceTotal), { currency: "ZMW" })
      : displaySaleMoney(baseInvoiceTotal);
  return (
    <div style={{ position: "fixed", top: 0, left: "-99999px", width: "680px", pointerEvents: "none", zIndex: -1 }}>
      <div
        ref={printRef as React.RefObject<HTMLDivElement>}
        style={{
          fontFamily: "Arial, Helvetica, sans-serif",
          fontSize: "8pt",
          padding: "8px",
          backgroundColor: "white",
          color: "black",
          width: "100%",
          fontWeight: "normal",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        <SafeStyle
          css={`
            @media print {
              body {
                font-family: Arial, Helvetica, sans-serif !important;
              }
              * {
                font-family: Arial, Helvetica, sans-serif !important;
                font-variant-numeric: tabular-nums !important;
              }
            }
          `}
        />
        {/* Title */}
        <div
          style={{
            textAlign: "center",
            fontWeight: "900",
            fontSize: "13pt",
            letterSpacing: "1px",
            marginBottom: "4px",
          }}
        >
          {t("pos.invoiceTemplate.posInvoice")}
        </div>

        {/* Invoice Info - Date/Time left, User right */}
        <div
          style={{
            fontSize: "8pt",
            fontWeight: "700",
            display: "flex",
            justifyContent: "space-between",
            borderTop: "1.5px solid black",
            borderBottom: "1.5px solid black",
            padding: "3px 0",
            marginBottom: "4px",
          }}
        >
          <span>{tNode("pos.invoiceTemplate.date", { saleDate: savedSale?.saleDate })}</span>
          <span>{tNode("pos.invoiceTemplate.user", { printUserName })}</span>
        </div>

        {/* Historical rate on Mali receipts and locked USD/ZMW on Zambia invoices. */}
        {(hasLockedZmw ||
          (selectedCompany?.name?.toLowerCase().includes("mali") &&
            (savedSale?.voucher?.exchangeRate || exchangeRate))) && (
          <div
            style={{
              fontSize: "8pt",
              fontWeight: "700",
              marginBottom: "4px",
              padding: "3px",
              border: "1.5px solid black",
              textAlign: "center",
            }}
          >
            <span style={{ fontWeight: "900" }}>{t("pos.invoiceTemplate.dailyRate")}</span> $1 ={" "}
            {hasLockedZmw
              ? lockedRate.toLocaleString(undefined, { maximumFractionDigits: 6 })
              : formatNumber(parseFloat(String(savedSale?.voucher?.exchangeRate ?? "")) || exchangeRate || 0)}{" "}
            {hasLockedZmw ? "ZMW" : "CFA"}
          </div>
        )}

        {/* Credit Sale Customer Info */}
        {savedSale?.isCreditSale && savedSale?.customer && (
          <div
            style={{
              fontSize: "8pt",
              fontWeight: "700",
              marginBottom: "4px",
              padding: "3px",
              border: "1.5px solid black",
            }}
          >
            <div style={{ fontWeight: "900" }}>{t("pos.invoiceTemplate.creditSale")}</div>
            <div>{tNode("pos.invoiceTemplate.customer", { name: savedSale.customer.name })}</div>
          </div>
        )}

        {/* Items Table — NO Tailwind classes; only inline styles so html2canvas renders correctly */}
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "8pt",
            lineHeight: "1.5",
            fontVariantNumeric: "tabular-nums",
            border: "1px solid #999",
            fontFamily: "Arial, Helvetica, sans-serif",
          }}
        >
          <InvoiceItemsHeader hasLockedZmw={hasLockedZmw} />
          <InvoiceItemsBody
            savedSale={savedSale}
            fmtPrint={fmtPrint}
            hasLockedZmw={hasLockedZmw}
            nativeUnits={nativeUnits}
            displaySaleMoney={displaySaleMoney}
            nativeLineAmount={nativeLineAmount}
            fmtPrintCurrency={fmtPrintCurrency}
          />
          <InvoiceItemsFooter fmtPrint={fmtPrint} savedSale={savedSale} formattedInvoiceTotal={formattedInvoiceTotal} />
        </table>

        {/* Total Paid */}
        <div
          style={{
            fontSize: "11pt",
            fontWeight: "900",
            marginTop: "5px",
            paddingTop: "5px",
            borderTop: "1.5px solid #333",
            display: "flex",
            justifyContent: "space-between",
          }}
        >
          <span>{t("pos.invoiceTemplate.totalPaid")}</span>
          <span>{formattedInvoiceTotal}</span>
        </div>

        {/* Notes - dir=auto handles Arabic RTL automatically */}
        {savedSale?.voucher?.description && (
          <div
            dir="auto"
            style={{
              fontSize: "8pt",
              fontWeight: "600",
              marginTop: "5px",
              padding: "3px",
              border: "1.5px solid black",
            }}
          >
            <span style={{ fontWeight: "900" }}>{t("pos.invoiceTemplate.note")}</span> {savedSale.voucher.description}
          </div>
        )}

        {/* Footer */}
        <div
          style={{
            textAlign: "center",
            fontSize: "7.5pt",
            fontWeight: "700",
            marginTop: "6px",
            paddingTop: "4px",
            borderTop: "1.5px solid black",
          }}
        >
          <div>{t("pos.invoiceTemplate.thankYouForYourBusiness")}</div>
        </div>
      </div>
    </div>
  );
}
