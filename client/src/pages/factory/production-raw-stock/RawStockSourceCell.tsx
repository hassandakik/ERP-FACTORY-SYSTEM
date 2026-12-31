import { formatDate } from "@/lib/format";
import type { RawStockRow } from "./RawStockTableHeader";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

/** The supplier behind a raw stock row, with its last offload. Clicking the name opens its mix batch history. */
export function RawStockSourceCell({
  openHistory,
  row,
}: {
  openHistory: (row: RawStockRow) => void;
  row: RawStockRow;
}) {
  const { tNode } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="flex flex-col">
      <button
        className="w-fit cursor-pointer text-start text-sm font-semibold text-foreground hover:text-primary hover:underline"
        onClick={(e) => {
          e.stopPropagation();
          openHistory(row);
        }}
        data-testid={`link-supplier-name-${row.supplierId}`}
      >
        {row.supplierName}
      </button>
      <span className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
        {tNode("factory-raw.lastOffload", {
          toLocaleDateString: formatDate(row.lastOffloaded),
        })}
        {row.sourceType === "OPENING_BALANCE" && (
          <span className="inline-flex items-center px-1.5 rounded-sm border border-info-soft-border bg-info-soft text-info-soft-foreground font-medium">
            OB
          </span>
        )}
      </span>
    </div>
  );
}
