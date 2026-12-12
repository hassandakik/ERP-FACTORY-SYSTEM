import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
// Extracted from ./InvoiceTemplate.tsx

export function InvoiceItemsHeader({ hasLockedZmw }: { hasLockedZmw: boolean }) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <thead>
      <tr style={{ backgroundColor: "#e0e0e0" }}>
        <th
          style={{
            textAlign: "left",
            padding: "4px 6px",
            width: "34%",
            fontWeight: "900",
            border: "1px solid #999",
            verticalAlign: "middle",
          }}
        >
          {t("pos.invoiceItemsHeader.description")}
        </th>
        <th
          style={{
            textAlign: "center",
            padding: "4px 6px",
            width: "7%",
            fontWeight: "900",
            border: "1px solid #999",
            verticalAlign: "middle",
          }}
        >
          {t("pos.invoiceItemsHeader.qty")}
        </th>
        <th
          style={{
            textAlign: "center",
            padding: "4px 6px",
            width: "10%",
            fontWeight: "900",
            border: "1px solid #999",
            verticalAlign: "middle",
          }}
        >
          {hasLockedZmw ? "Rate (K)" : "Rate"}
        </th>
        <th
          style={{
            textAlign: "center",
            padding: "4px 6px",
            width: "11%",
            fontWeight: "900",
            border: "1px solid #999",
            verticalAlign: "middle",
          }}
        >
          {hasLockedZmw ? "Amt (K)" : "Amt"}
        </th>
        <th
          style={{
            textAlign: "center",
            padding: "4px 6px",
            width: "11%",
            fontWeight: "900",
            border: "1px solid #999",
            verticalAlign: "middle",
          }}
        >
          {hasLockedZmw ? "Config (USD)" : "Config"}
        </th>
        <th
          style={{
            textAlign: "center",
            padding: "4px 6px",
            width: "13%",
            fontWeight: "900",
            border: "1px solid #999",
            verticalAlign: "middle",
          }}
        >
          {hasLockedZmw ? "P/L Bale (USD)" : "P/L Bale"}
        </th>
        <th
          style={{
            textAlign: "center",
            padding: "4px 6px",
            width: "14%",
            fontWeight: "900",
            border: "1px solid #999",
            verticalAlign: "middle",
          }}
        >
          {hasLockedZmw ? "Total P/L (USD)" : "Total P/L"}
        </th>
      </tr>
    </thead>
  );
}
