import { Button } from "@/components/ui/button";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
import {
  ServerHeaderFilterMenu,
  type ServerHeaderContract,
  type ServerHeaderState,
} from "@/pages/stock-ledger/ServerHeaderFilterMenu";
import type { HeaderKind } from "@shared/columnHeaderConditions";
import { RETAIL_VARIANT_REPORT_DEFAULT_LIMIT } from "@shared/retailVariantReportLimit";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

export type VariantHeaderColumns<Field extends string> = {
  fields: readonly Field[];
  labels: Record<Field, string>;
  kinds: Record<Field, HeaderKind>;
  contract: ServerHeaderContract<Field>;
};

/**
 * Header rules, sorts and facet values are evaluated by the report SQL before
 * its 2,000-row limit, so they stay complete when the loaded rows are capped.
 * Money columns have no menu; CSV keeps exporting the toolbar-scoped report.
 */
export function useVariantReportColumnRules<Field extends string>(
  columns: VariantHeaderColumns<Field>,
  state: ServerHeaderState,
  rowCount: number,
  prefix: string
) {
  const { t } = useModuleTranslation(retailCatalog);

  const phone = useErpPhoneLayout();
  const menu = (field: Field, layout: "desktop" | "mobile") => (
    <ServerHeaderFilterMenu
      field={field}
      contract={columns.contract}
      label={columns.labels[field]}
      kind={columns.kinds[field]}
      state={state}
      testId={`${prefix}-${layout}-${field}`}
      facetKey={`${prefix}-facet`}
      fallbackError="Could not load the variant report."
    />
  );
  return {
    header: (field: Field) => (phone ? columns.labels[field] : menu(field, "desktop")),
    controls: (
      <>
        {phone && (
          <ColumnFilterToolbar testId={`${prefix}-mobile-filters`} label={t("retail.variantFilters.columnFilters")}>
            {columns.fields.map((field) => (
              <span key={field}>{menu(field, "mobile")}</span>
            ))}
          </ColumnFilterToolbar>
        )}
        {rowCount >= RETAIL_VARIANT_REPORT_DEFAULT_LIMIT && (
          <p className="mb-2 text-xs text-muted-foreground" data-testid={`${prefix}-capped`}>
            {t("retail.variantFilters.rowLimit")}
          </p>
        )}
        {state.query && (
          <div
            className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
            data-testid={`${prefix}-filtered`}
          >
            <Button type="button" size="sm" variant="ghost" className="h-6 px-2" onClick={() => state.setQuery("")}>
              {t("retail.variantFilters.clearColumnFilters")}
            </Button>
          </div>
        )}
      </>
    ),
  };
}
