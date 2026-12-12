import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { StockReportColumnControls, useStockReportColumnMenus, type StockReportColumn } from "@/pages/stock-ledger/stockReportColumnMenus";

type RevisionLine = {
  stockItemName?: string;
  sourceLocationName?: string | null;
  originalQuantity?: string | number;
  delta?: string | number;
  newQuantity?: string | number;
};
const COLUMNS: StockReportColumn<RevisionLine>[] = [
  { id: "item", label: "Item", kind: "text", value: (r) => r.stockItemName },
  { id: "from", label: "From", kind: "text", value: (r) => r.sourceLocationName },
  { id: "was", label: "Was", kind: "number", value: (r) => r.originalQuantity },
  { id: "change", label: "Change", kind: "number", value: (r) => r.delta },
  { id: "now", label: "Now", kind: "number", value: (r) => r.newQuantity },
];

export function RevisionHistoryLines({ rows, scope, readOnly, formatNumber }: {
  rows: RevisionLine[];
  scope: string;
  readOnly: boolean;
  formatNumber: (num: number, decimals?: number) => string;
}) {
  const menus = useStockReportColumnMenus(readOnly ? rows : [], COLUMNS, JSON.stringify([scope, readOnly]), "transfer-revision-history");
  const visible = readOnly ? menus.filteredRows : rows;
  const originals = new Map(rows.map((row, index) => [row, index]));
  const headers = ["Item", "From", "Was", "Change", "Now"];
  return (
    <div className="overflow-x-auto">
      {readOnly && <StockReportColumnControls menus={menus} allSurfaces note="Filters affect historical display only. Revision records and totals remain unchanged." />}
      <MobileCardsTable className="w-full text-sm">
        <thead className="bg-muted/30">
          <tr>
            {headers.map((header, index) => <th key={header} className={index < 2 ? "text-start p-2 font-medium" : "text-end p-2 font-medium"}>{header}</th>)}
          </tr>
        </thead>
        <tbody>
          {!visible.length && <tr><td colSpan={5} className="py-6 text-center text-muted-foreground">No matching revision lines.</td></tr>}
          {visible.map((item) => {
            const delta = parseFloat(String(item.delta ?? "0"));
            return (
              <tr key={originals.get(item)} className="border-t">
                <td className="p-2 font-medium">{item.stockItemName}</td>
                <td className="p-2 text-muted-foreground">{item.sourceLocationName || "—"}</td>
                <td className="p-2 text-end font-mono text-muted-foreground">{formatNumber(parseFloat(String(item.originalQuantity ?? "0")), 0)}</td>
                <td className={`p-2 text-end font-mono font-semibold ${delta > 0 ? "text-success-soft-foreground" : "text-destructive"}`}>{delta > 0 ? "+" : ""}{formatNumber(delta, 0)}</td>
                <td className="p-2 text-end font-mono font-semibold">{formatNumber(parseFloat(String(item.newQuantity ?? "0")), 0)}</td>
              </tr>
            );
          })}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}
