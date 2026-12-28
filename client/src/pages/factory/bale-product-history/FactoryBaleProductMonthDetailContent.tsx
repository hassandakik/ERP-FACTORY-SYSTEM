import type { BaleItem } from "@/pages/factory/bale-product-history/types";
import type { WeightEditBale } from "@/components/BaleWeightEditDialog";
import type { Dispatch, SetStateAction } from "react";
// Extracted from ./FactoryBaleProductMonthDetail.tsx
import { formatQuantity } from "@/lib/format";
import { Pencil } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { BaleHistoryStatusBadge } from "./BaleHistoryStatusBadge";
import { useFactoryBaleProductMonthDetailState } from "./useFactoryBaleProductMonthDetailState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, FactoryProductionMessage } from "@/i18n/catalog/factory-production";
import { sumRows } from "@/lib/sumRows";

export const BALE_CODE_COLUMN: DataTableColumn<BaleItem> = {
  id: "baleCode",
  header: <FactoryProductionMessage k="factory-production.baleCode2" />,
  className: "font-medium font-mono",
  cellProps: (bale) => ({ "data-testid": `text-bale-code-${bale.id}` }),
  cell: (bale) => bale.baleCode,
};

export function FactoryBaleProductMonthDetailContent({
  filteredData,
  formatAmount,
  formatDateTime,
  hiddenCost,
  navigate,
  sellingPricePerBale,
  setWeightEditBale,
  noRuleMatches = false,
}: { noRuleMatches?: boolean } & Pick<
  ReturnType<typeof useFactoryBaleProductMonthDetailState>,
  | "filteredData"
  | "formatAmount"
  | "formatDateTime"
  | "hiddenCost"
  | "navigate"
  | "sellingPricePerBale"
  | "setWeightEditBale"
>) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="hidden md:block overflow-x-auto">
      <DataTable
        columns={[
          BALE_CODE_COLUMN,
          {
            id: "reference",
            header: t("factory-production.reference"),
            cellProps: (bale) => ({ "data-testid": `text-reference-${bale.id}` }),
            cell: (bale) => (
              <button
                className="font-mono text-sm text-primary underline-offset-2 hover:underline cursor-pointer"
                onClick={() => navigate(`/factory/barcode-lookup?ref=${encodeURIComponent(bale.referenceNumber)}`)}
                data-testid={`button-ref-lookup-${bale.id}`}
              >
                {bale.referenceNumber}
              </button>
            ),
          },
          {
            id: "weight",
            header: t("factory-production.weightKg"),
            numeric: true,
            className: "font-mono",
            cellProps: (bale) => ({ "data-testid": `text-weight-${bale.id}` }),
            cell: (bale) => (
              <span className="inline-flex items-center gap-1.5 group">
                {formatQuantity(Number(bale.weightKg))}
                <CorrectWeightButton setWeightEditBale={setWeightEditBale} bale={bale} />
              </span>
            ),
            total: (rows) => formatQuantity(sumRows(rows, (bale) => bale.weightKg)),
          },
          !hiddenCost.includes("bale_history_total_cost") && {
            id: "sellPrice",
            header: t("factory-production.sellPrice"),
            numeric: true,
            className: "font-mono",
            cellProps: (bale) => ({ "data-testid": `text-sell-price-${bale.id}` }),
            cell: () => (sellingPricePerBale > 0 ? formatAmount(sellingPricePerBale) : "—"),
          },
          {
            id: "status",
            header: t("factory-production.status"),
            cellProps: (bale) => ({ "data-testid": `text-status-${bale.id}` }),
            cell: (bale) => <BaleHistoryStatusBadge bale={bale} />,
          },
          {
            id: "date",
            header: t("factory-production.dateTime"),
            cellProps: (bale) => ({ "data-testid": `text-date-${bale.id}` }),
            cell: (bale) => formatDateTime(bale.createdAt),
          },
        ]}
        rows={filteredData}
        rowKey={(bale) => bale.id}
        rowProps={(bale) => ({ "data-testid": `row-bale-${bale.id}` })}
        emptyMessage={
          noRuleMatches ? (
            <span data-testid="text-no-matches">{t("factory-production.noBalesMatchThe2")}</span>
          ) : (
            <span data-testid="text-no-data">{t("factory-production.noBalesFoundFor2")}</span>
          )
        }
      />
    </div>
  );
}

export function CorrectWeightButton({
  setWeightEditBale,
  bale,
}: {
  setWeightEditBale: Dispatch<SetStateAction<WeightEditBale | null>>;
  bale: BaleItem;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <button
      className="opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity p-0.5 rounded-sm hover:bg-muted"
      onClick={() =>
        setWeightEditBale({
          id: bale.id,
          referenceNumber: bale.referenceNumber,
          weightKg: bale.weightKg,
        })
      }
      title={t("factory-production.correctWeight")}
      data-testid={`button-edit-weight-${bale.id}`}
    >
      <Pencil className="h-3 w-3 text-muted-foreground" />
    </button>
  );
}
