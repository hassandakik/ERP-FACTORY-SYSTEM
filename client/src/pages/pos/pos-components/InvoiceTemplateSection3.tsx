// Extracted from ./InvoiceTemplate.tsx
import { type InvoiceSaleItem, type InvoiceSale } from "./InvoiceTemplateSection2";

export function InvoiceTemplateSection3({
  fmtPrint,
  savedSale,
  formattedInvoiceTotal,
}: {
  fmtPrint: (val: number | string | null | undefined, prefix?: string) => string;
  savedSale: InvoiceSale | null | undefined;
  formattedInvoiceTotal: string;
}) {
  return (
    <tfoot>
      <tr style={{ backgroundColor: "#e0e0e0" }}>
        <td style={{ padding: "4px 6px", fontWeight: "900", border: "1px solid #999", verticalAlign: "middle" }}>
          TOTAL
        </td>
        <td
          style={{
            textAlign: "center",
            padding: "4px 6px",
            fontWeight: "900",
            border: "1px solid #999",
            verticalAlign: "middle",
          }}
        >
          {fmtPrint(
            (savedSale?.items ?? []).reduce(
              (sum: number, item: InvoiceSaleItem) => sum + parseFloat(String(item.quantity || 0)),
              0
            )
          )}
        </td>
        <td style={{ border: "1px solid #999" }}></td>
        <td
          style={{
            textAlign: "center",
            padding: "4px 6px",
            fontWeight: "900",
            border: "1px solid #999",
            verticalAlign: "middle",
          }}
        >
          {formattedInvoiceTotal}
        </td>
        <td style={{ border: "1px solid #999" }}></td>
        <td style={{ border: "1px solid #999" }}></td>
        <td
          style={{
            textAlign: "center",
            padding: "4px 6px",
            fontWeight: "900",
            border: "1px solid #999",
            verticalAlign: "middle",
            color: (() => {
              const t = (savedSale?.items ?? []).reduce(
                (s: number, i: InvoiceSaleItem) =>
                  s +
                  (parseFloat(String(i.rateUSD || i.rate)) - parseFloat(String(i.configuredPrice || "0"))) *
                    parseFloat(String(i.quantity)),
                0
              );
              return t > 0 ? "#0a7e1f" : t < 0 ? "#c2272d" : undefined;
            })(),
          }}
        >
          {(() => {
            const t = (savedSale?.items ?? []).reduce(
              (s: number, i: InvoiceSaleItem) =>
                s +
                (parseFloat(String(i.rateUSD || i.rate)) - parseFloat(String(i.configuredPrice || "0"))) *
                  parseFloat(String(i.quantity)),
              0
            );
            return fmtPrint(t, "$");
          })()}
        </td>
      </tr>
    </tfoot>
  );
}
