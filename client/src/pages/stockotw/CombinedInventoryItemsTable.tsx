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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockotwCatalog, stockotwText } from "@/i18n/catalog/stockotw";

// Quantity and name facets only. Avg Rate and Total Value are derived from stock
// rates and container costs and are never offered as filters, for any grant.
const GROUP_COLUMNS: StockReportColumn<StockGroupSummary>[] = [
  {
    id: "group",
    get label() {
      return stockotwText("stockotw.stockGroup");
    },
    kind: "text",
    value: (r) => r.stockGroupName,
  },
  {
    id: "items",
    get label() {
      return stockotwText("stockotw.items");
    },
    kind: "number",
    value: (r) => r.itemCount,
  },
  {
    id: "otw",
    get label() {
      return stockotwText("stockotw.otwQty2");
    },
    kind: "number",
    value: (r) => r.otwQty,
  },
  {
    id: "inHand",
    get label() {
      return stockotwText("stockotw.inHandQty");
    },
    kind: "number",
    value: (r) => r.inHandQty,
  },
  {
    id: "total",
    get label() {
      return stockotwText("stockotw.totalQty");
    },
    kind: "number",
    value: (r) => r.totalQty,
  },
];
const ITEM_COLUMNS: StockReportColumn<CombinedRow>[] = [
  {
    id: "name",
    get label() {
      return stockotwText("stockotw.itemName");
    },
    kind: "text",
    value: (r) => r.stockItemName,
  },
  {
    id: "group",
    get label() {
      return stockotwText("stockotw.stockGroup");
    },
    kind: "text",
    value: (r) => r.stockGroupName || null,
  },
  {
    id: "otw",
    get label() {
      return stockotwText("stockotw.otwQty2");
    },
    kind: "number",
    value: (r) => r.otwQty,
  },
  {
    id: "inHand",
    get label() {
      return stockotwText("stockotw.inHandQty");
    },
    kind: "number",
    value: (r) => r.inHandQty,
  },
  {
    id: "total",
    get label() {
      return stockotwText("stockotw.totalQty");
    },
    kind: "number",
    value: (r) => r.totalQty,
  },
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
  const { t } = useModuleTranslation(stockotwCatalog);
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
        title={t("stockotw.noStockGroupsFound")}
        description={t("stockotw.tryAdjustingYourSearch")}
        className="py-16"
      />
    );
  }

  return (
    <div className="space-y-2">
      {filtersReady && <StockReportColumnControls menus={menus} allSurfaces />}
      {!visible.length && <EmptyState title={t("stockotw.noMatchingStockGroups")} />}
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
  const { t } = useModuleTranslation(stockotwCatalog);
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
    return (
      <EmptyState icon={Layers} title={t("stockotw.noStockItemsFound2")} description={emptyMessage} className="py-16" />
    );
  }

  return (
    <>
      {filtersReady && <StockReportColumnControls menus={menus} allSurfaces />}
      {!visible.length && <EmptyState title={t("stockotw.noMatchingStockItems")} />}
      {/* Desktop table */}
      <div className="hidden md:block phone-land:hidden">
        <Table mobileLayout="cards">
          <TableHeader className="bg-muted">
            <TableRow>
              <TableHead>{t("stockotw.itemName")}</TableHead>
              <TableHead className="text-end">{t("stockotw.otwQty2")}</TableHead>
              <TableHead className="text-end">{t("stockotw.inHandQty")}</TableHead>
              <TableHead className="text-end">{t("stockotw.totalQty")}</TableHead>
              {costFieldsAllowed && (
                <>
                  <TableHead className="text-end">{t("stockotw.avgRate")}</TableHead>
                  <TableHead className="text-end">{t("stockotw.totalValue")}</TableHead>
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
      <InventoryMobileCards
        visible={visible}
        costFieldsAllowed={costFieldsAllowed}
        formatAmount={formatAmount}
        rows={rows}
        totals={totals}
      />
    </>
  );
}

function InventoryMobileCards({
  visible,
  costFieldsAllowed,
  formatAmount,
  rows,
  totals,
}: {
  visible: CombinedRow[];
  costFieldsAllowed: boolean;
  formatAmount: (v: number) => string;
  rows: CombinedRow[];
  totals: { otwQty: number; inHandQty: number; totalQty: number; combinedValue: number };
}) {
  return (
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
  );
}
