import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import type { RateMatrix, RealizedList, Valuation } from "./monetaryFxAccountingTypes";
import { buildExtraFxSheets } from "./monetaryFxExportSheets";

/** Excel export of the rate matrix, the cash/bank valuation and the realized FX list, as the page shows them. */
export function MonetaryFxExportMenu({
  asOfDate,
  rates,
  valuation,
  realized,
}: {
  asOfDate: string;
  rates: RateMatrix | undefined;
  valuation: Valuation | undefined;
  realized: RealizedList | undefined;
}) {
  return (
    <RowsExportMenu
      title="Multi-Currency Accounting"
      period={{ to: asOfDate }}
      sheetName="Exchange rates"
      rows={rates?.rates ?? []}
      columns={[
        { header: "Currency", value: (row) => row.currency },
        { header: "USD per unit", value: (row) => row.rate?.rateBasePerUnit, type: "exchange-rate" },
        { header: "Units per USD", value: (row) => row.rate?.rateUnitPerBase, type: "exchange-rate" },
        { header: "Effective date", value: (row) => row.rate?.effectiveDate },
        { header: "Stored direction", value: (row) => row.rate?.source ?? "No recorded rate" },
      ]}
      extraSheets={buildExtraFxSheets(valuation, realized)}
      resource="erp.accounts"
      data-testid="button-export-monetary-fx"
    />
  );
}
