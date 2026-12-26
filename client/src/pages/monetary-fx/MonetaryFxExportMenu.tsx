import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import type { RateMatrix, RealizedList, Valuation } from "./monetaryFxAccountingTypes";
import { buildExtraFxSheets } from "./monetaryFxExportSheets";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { monetaryFxCatalog } from "@/i18n/catalog/monetary-fx";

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
  const { t } = useModuleTranslation(monetaryFxCatalog);
  return (
    <RowsExportMenu
      title={t("monetary-fx.multiCurrencyAccounting")}
      period={{ to: asOfDate }}
      sheetName={t("monetary-fx.exchangeRates")}
      rows={rates?.rates ?? []}
      columns={[
        { header: t("monetary-fx.currency"), value: (row) => row.currency },
        { header: t("monetary-fx.usdPerUnit"), value: (row) => row.rate?.rateBasePerUnit, type: "exchange-rate" },
        { header: t("monetary-fx.unitsPerUsd"), value: (row) => row.rate?.rateUnitPerBase, type: "exchange-rate" },
        { header: t("monetary-fx.effectiveDate"), value: (row) => row.rate?.effectiveDate },
        {
          header: t("monetary-fx.storedDirection"),
          value: (row) => row.rate?.source ?? t("monetary-fx.noRecordedRate"),
        },
      ]}
      extraSheets={buildExtraFxSheets(valuation, realized)}
      resource="erp.accounts"
      data-testid="button-export-monetary-fx"
    />
  );
}
