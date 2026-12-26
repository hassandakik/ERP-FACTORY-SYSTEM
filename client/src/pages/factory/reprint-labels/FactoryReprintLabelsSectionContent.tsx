// Extracted from ./FactoryReprintLabelsSection.tsx
import type { ReprintBaleRow } from "@/pages/factory/reprint-labels/factoryReprintLabelsPrinting";
import type { DataTableColumn } from "@/components/ui/data-table";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useFactoryReprintLabelsState } from "./useFactoryReprintLabelsState";

import { DataTable } from "@/components/ui/data-table";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, FactoryStockMessage } from "@/i18n/catalog/factory-stock";

type ReprintLabelsRow = {
  row: ReprintBaleRow;
  checked: boolean;
  articleCode: string;
  prodName: string;
};

const REFERENCE_NO_TO_PCS_COLUMNS: DataTableColumn<ReprintLabelsRow>[] = [
  {
    id: "referenceNo",
    header: <FactoryStockMessage k="factory-stock.referenceNo" />,
    className: "font-mono text-muted-foreground",
    cell: ({ row }) => row.bale.referenceNumber || row.bale.baleCode,
  },
  {
    id: "baleName",
    header: <FactoryStockMessage k="factory-stock.baleName" />,
    className: "font-medium",
    cell: ({ prodName }) => prodName,
  },
  {
    id: "articleCode",
    header: <FactoryStockMessage k="factory-stock.articleCode" />,
    className: "font-mono text-muted-foreground",
    cell: ({ articleCode }) => articleCode,
  },
  {
    id: "weightKg",
    header: <FactoryStockMessage k="factory-stock.weightKg2" />,
    numeric: true,
    className: "font-mono",
    cell: ({ row }) =>
      formatNumber(parseFloat(row.bale.weightKg), {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
  },
  {
    id: "pcs",
    header: <FactoryStockMessage k="factory-stock.pcs" />,
    numeric: true,
    className: "font-mono",
    cell: ({ row }) => row.bale.quantity,
  },
];

export function FactoryReprintLabelsSectionContent({
  balesData,
  filteredBales,
  selectedIds,
  toggleSelect,
}: Pick<
  Pick<
    ReturnType<typeof useFactoryReprintLabelsState>,
    | "allFilteredSelected"
    | "articleCodeFilters"
    | "articleCodeSearch"
    | "articlePickerOpen"
    | "balesData"
    | "balesLoading"
    | "deselectAll"
    | "filteredBales"
    | "handlePrint"
    | "recordChanges"
    | "search"
    | "selectAll"
    | "selectedIds"
    | "setArticleCodeFilters"
    | "setArticleCodeSearch"
    | "setArticlePickerOpen"
    | "setSearch"
    | "toggleSelect"
    | "uniqueArticleCodes"
    | "balesError"
    | "refetchBales"
  >,
  "balesData" | "filteredBales" | "selectedIds" | "toggleSelect"
>) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  return (
    <>
      <div className="text-xs text-muted-foreground">
        {tNode("factory-stock.showingOfBales", { count: filteredBales.length, count2: balesData.length })}
        {selectedIds.size > 0 && (
          <span className="ms-2 font-medium text-foreground">
            {tNode("factory-stock.selected3", { size: selectedIds.size })}
          </span>
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden sm:block rounded-md border overflow-x-auto">
        <DataTable
          columns={[
            {
              id: "select",
              header: "",
              label: t("factory-stock.select2"),
              align: "center",
              headerClassName: "w-10",
              cell: ({ row, checked }) => (
                <Checkbox
                  aria-label={row.bale.referenceNumber || row.bale.baleCode}
                  checked={checked}
                  onCheckedChange={() => toggleSelect(row.bale.id)}
                  data-testid={`checkbox-bale-${row.bale.id}`}
                  onClick={(e) => e.stopPropagation()}
                />
              ),
            },
            ...REFERENCE_NO_TO_PCS_COLUMNS,
          ]}
          rows={filteredBales.map((row) => {
            const checked = selectedIds.has(row.bale.id);
            const articleCode = row.product?.articleCode || row.bale.articleCode || row.bale.category || "-";
            const prodName = row.bale.productName || row.product?.name || row.bale.category || "-";
            return { row, checked, articleCode, prodName };
          })}
          rowKey={({ row }) => row.bale.id}
          onRowClick={({ row }) => toggleSelect(row.bale.id)}
          rowProps={({ row, checked }) => ({
            className: `border-t h-11 cursor-pointer transition-colors ${checked ? "bg-primary/5" : "hover:bg-muted/30"}`,
            "data-testid": `row-bale-${row.bale.id}`,
          })}
          mobileLayout="scroll"
          wrapperClassName="rounded-none border-0"
        />
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden space-y-2">
        {filteredBales.map((row) => {
          const checked = selectedIds.has(row.bale.id);
          const articleCode = row.product?.articleCode || row.bale.articleCode || row.bale.category || "-";
          const prodName = row.bale.productName || row.product?.name || row.bale.category || "-";
          return (
            <Card
              key={row.bale.id}
              className={`p-3 cursor-pointer transition-colors ${checked ? "ring-2 ring-primary" : ""}`}
              onClick={() => toggleSelect(row.bale.id)}
              data-testid={`card-bale-${row.bale.id}`}
            >
              <div className="flex items-start gap-2">
                <Checkbox
                  aria-label={row.bale.referenceNumber || row.bale.baleCode}
                  checked={checked}
                  onCheckedChange={() => toggleSelect(row.bale.id)}
                  data-testid={`checkbox-bale-mobile-${row.bale.id}`}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-0.5"
                />
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm truncate">{prodName}</div>
                  <div className="text-xs text-muted-foreground font-mono mt-0.5">
                    {row.bale.referenceNumber || row.bale.baleCode}
                  </div>
                  <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                    <span>{articleCode}</span>
                    <span>
                      {formatNumber(parseFloat(row.bale.weightKg), {
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                      })}{" "}
                      KG
                    </span>
                    <span>{tNode("factory-stock.pcS", { quantity: row.bale.quantity })}</span>
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
