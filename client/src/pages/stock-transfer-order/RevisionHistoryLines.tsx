import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "@/pages/stock-ledger/stockReportColumnMenus";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockTransferOrderCatalog, stockTransferOrderText } from "@/i18n/catalog/stock-transfer-order";
import { formatQuantity } from "@/lib/format";

type RevisionLine = {
  stockItemName?: string;
  sourceLocationName?: string | null;
  originalQuantity?: string | number;
  delta?: string | number;
  newQuantity?: string | number;
};
const COLUMNS: StockReportColumn<RevisionLine>[] = [
  {
    id: "item",
    get label() {
      return stockTransferOrderText("stock-transfer-order.item");
    },
    kind: "text",
    value: (r) => r.stockItemName,
  },
  {
    id: "from",
    get label() {
      return stockTransferOrderText("stock-transfer-order.from3");
    },
    kind: "text",
    value: (r) => r.sourceLocationName,
  },
  {
    id: "was",
    get label() {
      return stockTransferOrderText("stock-transfer-order.was");
    },
    kind: "number",
    value: (r) => r.originalQuantity,
  },
  {
    id: "change",
    get label() {
      return stockTransferOrderText("stock-transfer-order.change");
    },
    kind: "number",
    value: (r) => r.delta,
  },
  {
    id: "now",
    get label() {
      return stockTransferOrderText("stock-transfer-order.now");
    },
    kind: "number",
    value: (r) => r.newQuantity,
  },
];

export function RevisionHistoryLines({
  rows,
  scope,
  readOnly,
}: {
  rows: RevisionLine[];
  scope: string;
  readOnly: boolean;
}) {
  const { t } = useModuleTranslation(stockTransferOrderCatalog);
  const menus = useStockReportColumnMenus(
    readOnly ? rows : [],
    COLUMNS,
    JSON.stringify([scope, readOnly]),
    "transfer-revision-history"
  );
  const isPhone = useErpPhoneLayout();
  const visible = readOnly ? menus.filteredRows : rows;
  const originals = new Map(rows.map((row, index) => [row, index]));
  return (
    <div className="overflow-x-auto">
      {readOnly && (
        <StockReportColumnControls
          menus={menus}
          phoneBreakpoint="sm"
          note={t("stock-transfer-order.filtersAffectHistoricalDisplay")}
        />
      )}
      <MobileCardsTable className="w-full text-sm">
        <thead className="bg-muted">
          <tr>
            {COLUMNS.map(({ id, label }, index) => (
              <th key={id} className={index < 2 ? "text-start p-2 font-medium" : "text-end p-2 font-medium"}>
                {readOnly && !isPhone ? menus.render(id, "desktop") : label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {!visible.length && (
            <tr>
              <td colSpan={5} className="py-6 text-center text-muted-foreground">
                {t("stock-transfer-order.noMatchingRevisionLines")}
              </td>
            </tr>
          )}
          {visible.map((item) => {
            const delta = parseFloat(String(item.delta ?? "0"));
            return (
              <tr key={originals.get(item)} className="border-t">
                <td className="p-2 font-medium">{item.stockItemName}</td>
                <td className="p-2 text-muted-foreground">{item.sourceLocationName || "—"}</td>
                <td className="p-2 text-end font-mono text-muted-foreground">
                  {formatQuantity(parseFloat(String(item.originalQuantity ?? "0")), 0)}
                </td>
                <td
                  className={`p-2 text-end font-mono font-semibold ${delta > 0 ? "text-success-soft-foreground" : "text-destructive"}`}
                >
                  {delta > 0 ? "+" : ""}
                  {formatQuantity(delta, 0)}
                </td>
                <td className="p-2 text-end font-mono font-semibold">
                  {formatQuantity(parseFloat(String(item.newQuantity ?? "0")), 0)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}
