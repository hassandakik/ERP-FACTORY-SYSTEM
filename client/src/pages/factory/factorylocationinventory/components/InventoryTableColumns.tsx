/**
 * InventoryTableColumns — extracted presentational sub-component rendering the
 * shared <colgroup> and <thead> for the regular and "Wipers & Garbage" stock
 * tables. Read-only: no business writes.
 *
 * Extracted from FactoryLocationInventoryProductView.tsx during the god-file split.
 */
import type { ReactNode } from "react";
import type { FactoryOwnedInventoryField } from "../ownedInventoryHeaderFilters";
import { SrTh } from "@/pages/factory/shared/proformaA11y";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, FactoryStockMessage, factoryStockText } from "@/i18n/catalog/factory-stock";

export function InventoryTableColumns({
  proformaMode,
  hideSellingPrice,
  col,
  renderHeader,
}: {
  proformaMode: boolean;
  hideSellingPrice: boolean;
  col: (key: string) => boolean;
  renderHeader?: (field: FactoryOwnedInventoryField) => ReactNode;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <>
      <colgroup>
        {proformaMode && <col style={{ width: "36px" }} />}
        <col style={{ minWidth: "200px" }} />
        {col("category") && <col style={{ width: "110px" }} />}
        <col style={{ width: "70px" }} />
        {proformaMode && <col style={{ width: "80px" }} />}
        {proformaMode && <col style={{ width: "110px" }} />}
        {col("avg_kg") && <col style={{ width: "110px" }} />}
        {!hideSellingPrice && col("sell_price") && <col style={{ width: "110px" }} />}
        {!hideSellingPrice && col("sell_value") && <col style={{ width: "130px" }} />}

        {col("total_kg") && <col style={{ width: "100px" }} />}
        {!proformaMode && col("actions") && <col style={{ width: "100px" }} />}
      </colgroup>
      <thead className="inventory-table-head bg-muted border-b-2 border-border/60 sticky top-0 z-30">
        <tr className="h-10">
          {proformaMode && <SrTh className="px-2" label={t("factory-stock.select2")} />}
          <th className="text-start px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide whitespace-nowrap">
            {renderHeader ? (
              <>
                {" "}
                <span className="print:hidden">{renderHeader("product")}</span>
                <span className="hidden print:inline">{t("factory-stock.product")}</span>
              </>
            ) : (
              t("factory-stock.product")
            )}
          </th>
          {renderCategoryColumn(col, renderHeader)}
          <th className="text-end px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide whitespace-nowrap">
            {renderTableHeader(renderHeader, proformaMode)}
          </th>
          {proformaMode && (
            <th className="text-end px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {t("factory-stock.qty")}
            </th>
          )}
          {proformaMode && (
            <th className="text-end px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide whitespace-nowrap">
              <FactoryStockMessage k="factory-stock.priceBale2" />
            </th>
          )}
          {col("avg_kg") && (
            <th className="text-end px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide whitespace-nowrap">
              {t("factory-stock.avgKgBale")}
            </th>
          )}
          {renderSellingPrice(hideSellingPrice, col)}
          {renderSaleValue(hideSellingPrice, col)}

          {renderWeightTotal(col, renderHeader)}
          {!proformaMode && col("actions") && (
            <th className="text-center px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {t("factory-stock.actions")}
            </th>
          )}
        </tr>
      </thead>
    </>
  );
}

function renderCategoryColumn(
  col: (key: string) => boolean,
  renderHeader: ((field: FactoryOwnedInventoryField) => ReactNode) | undefined
) {
  return (
    col("category") && (
      <th className="text-start px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
        {renderHeader ? (
          <>
            {" "}
            <span className="print:hidden">{renderHeader("category")}</span>
            <span className="hidden print:inline">
              <FactoryStockMessage k="factory-stock.category" />
            </span>
          </>
        ) : (
          <FactoryStockMessage k="factory-stock.category" />
        )}
      </th>
    )
  );
}

function renderTableHeader(
  renderHeader: ((field: FactoryOwnedInventoryField) => ReactNode) | undefined,
  proformaMode: boolean
) {
  return renderHeader ? (
    <>
      {" "}
      <span className="print:hidden">{renderHeader("bales")}</span>
      <span className="hidden print:inline">
        <FactoryStockMessage k="factory-stock.bales2" />
      </span>
    </>
  ) : proformaMode ? (
    factoryStockText("factory-stock.available2")
  ) : (
    factoryStockText("factory-stock.bales2")
  );
}

function renderWeightTotal(
  col: (key: string) => boolean,
  renderHeader: ((field: FactoryOwnedInventoryField) => ReactNode) | undefined
) {
  return (
    col("total_kg") && (
      <th className="text-end px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide whitespace-nowrap">
        {renderHeader ? (
          <>
            {" "}
            <span className="print:hidden">{renderHeader("total_kg")}</span>
            <span className="hidden print:inline">
              <FactoryStockMessage k="factory-stock.totalKg" />
            </span>
          </>
        ) : (
          <FactoryStockMessage k="factory-stock.totalKg" />
        )}
      </th>
    )
  );
}

function renderSellingPrice(hideSellingPrice: boolean, col: (key: string) => boolean) {
  return (
    !hideSellingPrice &&
    col("sell_price") && (
      <th className="text-end px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide whitespace-nowrap">
        <FactoryStockMessage k="factory-stock.sellPrice" />
      </th>
    )
  );
}

function renderSaleValue(hideSellingPrice: boolean, col: (key: string) => boolean) {
  return (
    !hideSellingPrice &&
    col("sell_value") && (
      <th className="text-end px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide whitespace-nowrap">
        <FactoryStockMessage k="factory-stock.sellValue2" />
      </th>
    )
  );
}
