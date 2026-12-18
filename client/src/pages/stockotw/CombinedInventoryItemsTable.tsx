import {
  StockReportColumnControls,
  useStockReportColumnMenus,
  type StockReportColumn,
} from "../stock-ledger/stockReportColumnMenus";
// Extracted from ./CombinedInventory.tsx to keep that module under the source-size cap.
import { useMemo } from "react";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Layers } from "lucide-react";
import type { CombinedRow, StockGroupSummary } from "./CombinedInventoryTypes";
import { EmptyState } from "@/components/ui/page-state";
import {
  GroupCard,
  GroupsTotalsFooter,
  ItemDesktopRow,
  ItemMobileCard,
  ItemsDesktopFooter,
  ItemsMobileTotal,
} from "./CombinedInventoryRowParts";

// Quantity and name facets only. Avg Rate and Total Value are derived from stock
// rates and container costs and are never offered as filters, for any grant.
const GROUP_COLUMNS: StockReportColumn<StockGroupSummary>[] = [
  { id: "group", label: "Stock Group", kind: "text", value: (r) => r.stockGroupName },
  { id: "items", label: "Items", kind: "number", value: (r) => r.itemCount },
  { id: "otw", label: "OTW Qty", kind: "number", value: (r) => r.otwQty },
  { id: "inHand", label: "In-Hand Qty", kind: "number", value: (r) => r.inHandQty },
  { id: "total", label: "Total Qty", kind: "number", value: (r) => r.totalQty },
];
const ITEM_COLUMNS: StockReportColumn<CombinedRow>[] = [
  { id: "name", label: "Item Name", kind: "text", value: (r) => r.stockItemName },
  { id: "group", label: "Stock Group", kind: "text", value: (r) => r.stockGroupName || null },
  { id: "otw", label: "OTW Qty", kind: "number", value: (r) => r.otwQty },
  { id: "inHand", label: "In-Hand Qty", kind: "number", value: (r) => r.inHandQty },
  { id: "total", label: "Total Qty", kind: "number", value: (r) => r.totalQty },
];

export function GroupsView({
  groups,
  filtersReady = false,
  filterScope = "",
  costFieldsAllowed = false,
  onSelectGroup,
  formatAmount,
}: {
  groups: StockGroupSummary[];
  filtersReady?: boolean;
  filterScope?: string;
  costFieldsAllowed?: boolean;
  onSelectGroup: (id: number | null) => void;
  formatAmount: (v: number) => string;
  isLoadingOtw: boolean;
}) {
  const menus = useStockReportColumnMenus(
    filtersReady ? groups : [],
    GROUP_COLUMNS,
    JSON.stringify([filterScope, filtersReady]),
    "combined-groups"
  );
  const visible = filtersReady ? menus.filteredRows : groups;
  if (groups.length === 0 && !filtersReady) {
    return (
      <EmptyState
        icon={Layers}
        title="No stock groups found"
        description="Try adjusting your search."
        className="py-16"
      />
    );
  }

  return (
    <div className="space-y-2">
      {filtersReady && <StockReportColumnControls menus={menus} allSurfaces />}
      {!visible.length && <EmptyState title="No matching stock groups" />}
      {visible.map((g) => (
        <GroupCard
          key={g.stockGroupId ?? "__null__"}
          group={g}
          costFieldsAllowed={costFieldsAllowed}
          onSelectGroup={onSelectGroup}
          formatAmount={formatAmount}
        />
      ))}

      <GroupsTotalsFooter groups={groups} costFieldsAllowed={costFieldsAllowed} formatAmount={formatAmount} />
    </div>
  );
}

export function ItemsTable({
  rows,
  filtersReady = false,
  filterScope = "",
  costFieldsAllowed = false,
  formatAmount,
  emptyMessage,
}: {
  rows: CombinedRow[];
  filtersReady?: boolean;
  filterScope?: string;
  costFieldsAllowed?: boolean;
  formatAmount: (v: number) => string;
  emptyMessage: string;
}) {
  const totals = useMemo(
    () => ({
      otwQty: rows.reduce((s, r) => s + r.otwQty, 0),
      inHandQty: rows.reduce((s, r) => s + r.inHandQty, 0),
      totalQty: rows.reduce((s, r) => s + r.totalQty, 0),
      combinedValue: rows.reduce((s, r) => s + r.combinedValue, 0),
    }),
    [rows]
  );

  const menus = useStockReportColumnMenus(
    filtersReady ? rows : [],
    ITEM_COLUMNS,
    JSON.stringify([filterScope, filtersReady]),
    "combined-items"
  );
  const visible = filtersReady ? menus.filteredRows : rows;
  if (rows.length === 0 && !filtersReady) {
    return <EmptyState icon={Layers} title="No stock items found" description={emptyMessage} className="py-16" />;
  }

  return (
    <>
      {filtersReady && <StockReportColumnControls menus={menus} allSurfaces />}
      {!visible.length && <EmptyState title="No matching stock items" />}
      {/* Desktop table */}
      <div className="hidden md:block phone-land:hidden">
        <Table mobileLayout="cards">
          <TableHeader className="bg-muted">
            <TableRow>
              <TableHead>Item Name</TableHead>
              <TableHead className="text-end">OTW Qty</TableHead>
              <TableHead className="text-end">In-Hand Qty</TableHead>
              <TableHead className="text-end">Total Qty</TableHead>
              {costFieldsAllowed && (
                <>
                  <TableHead className="text-end">Avg Rate</TableHead>
                  <TableHead className="text-end">Total Value</TableHead>
                </>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((row) => (
              <ItemDesktopRow
                key={row.stockItemId ?? row.stockItemName}
                row={row}
                costFieldsAllowed={costFieldsAllowed}
                formatAmount={formatAmount}
              />
            ))}
          </TableBody>
          <ItemsDesktopFooter
            count={rows.length}
            totals={totals}
            costFieldsAllowed={costFieldsAllowed}
            formatAmount={formatAmount}
          />
        </Table>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden phone-land:block space-y-2">
        {visible.map((row) => (
          <ItemMobileCard
            key={row.stockItemId ?? row.stockItemName}
            row={row}
            costFieldsAllowed={costFieldsAllowed}
            formatAmount={formatAmount}
          />
        ))}
        <ItemsMobileTotal
          count={rows.length}
          totals={totals}
          costFieldsAllowed={costFieldsAllowed}
          formatAmount={formatAmount}
        />
      </div>
    </>
  );
}
