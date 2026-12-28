import type { DayBale } from "@/pages/factory/bale-stock-entry/DailyScanTypes";
// Extracted from ./DailyScan.tsx. Memoized: the scan input re-renders the page on
// every keystroke, and this content can hold thousands of bale rows.
import { memo } from "react";
import { ChevronDown, ChevronUp, CheckCircle2, AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { formatNumber, formatDate } from "@/lib/format";
import { formatDatePattern } from "@/lib/format/dates";
import { cn } from "@/lib/utils";
import { formatDisplay } from "./DailyScanTypes";
import { StatusBadge } from "./getDailyScanPriority";
import { useDailyScanState } from "./useDailyScanState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  factoryProductionCatalog,
  factoryProductionText,
  FactoryProductionMessage,
} from "@/i18n/catalog/factory-production";
import { sumRows } from "@/lib/sumRows";

type DailyScanState = ReturnType<typeof useDailyScanState>;
type UnscannedBale = DailyScanState["unscanned"][number];
type ScannedBale = DailyScanState["scanned"][number];
type Bale = UnscannedBale | ScannedBale;

const dash = <span className="text-muted-foreground">—</span>;

function producedOn(date: string | null | undefined) {
  if (!date) return dash;
  return formatDate(date);
}

/** Columns shared by the unverified and scanned lists; scanned rows are muted. */
function baleColumns<Row extends Bale>(muted: boolean): DataTableColumn<Row>[] {
  const tone = muted ? "text-muted-foreground" : undefined;
  return [
    {
      id: "index",
      header: "#",
      phone: "hidden",
      className: "w-10 text-muted-foreground text-sm",
      cell: (_b, i) => i + 1,
    },
    {
      id: "ref",
      header: factoryProductionText("factory-production.refCode"),
      className: muted ? "font-mono font-medium text-muted-foreground" : "font-mono font-medium",
      cell: (b) => b.reference_number,
    },
    {
      id: "article",
      header: factoryProductionText("factory-production.articleCode"),
      className: cn("text-sm", tone),
      cell: (b) => b.article_code ?? dash,
    },
    {
      id: "product",
      header: factoryProductionText("factory-production.productName"),
      className: cn("text-sm", tone),
      cell: (b) => b.product_name ?? dash,
    },
    {
      id: "weight",
      header: factoryProductionText("factory-production.weightKg2"),
      align: "end",
      className: cn("font-mono text-sm", tone),
      cell: (b) => (b.weight_kg ? formatNumber(parseFloat(b.weight_kg)) : dash),
      total: (rows) => formatNumber(sumRows(rows, (b) => b.weight_kg)),
    },
    {
      id: "produced",
      header: factoryProductionText("factory-production.dateProduced"),
      className: "text-sm text-muted-foreground",
      cell: (b) => producedOn(b.date_bale_produced),
    },
    {
      id: "worker",
      header: factoryProductionText("factory-production.worker"),
      className: "text-sm text-muted-foreground",
      cell: (b) => b.worker_name ?? dash,
    },
    {
      id: "status",
      header: factoryProductionText("factory-production.status"),
      cell: (b) => <StatusBadge status={b.status} isInLoadingOrder={b.is_in_loading_order} isDeleted={b.is_deleted} />,
    },
  ];
}

function scannedBaleColumns({
  scannedRefMap,
  removeScan,
  removePending,
}: { removePending: boolean } & Pick<DailyScanState, "scannedRefMap" | "removeScan">): DataTableColumn<ScannedBale>[] {
  return [
    ...baleColumns<ScannedBale>(true),
    {
      id: "scannedAt",
      header: factoryProductionText("factory-production.scannedAt"),
      align: "end",
      className: "text-sm text-muted-foreground",
      cell: (b) => {
        const scan = scannedRefMap.get(b.reference_number);
        return scan ? formatDatePattern(scan.scanned_at, "HH:mm:ss") : "—";
      },
    },
    {
      id: "actions",
      header: (
        <span className="sr-only">
          <FactoryProductionMessage k="factory-production.actions" />
        </span>
      ),
      label: factoryProductionText("factory-production.actions"),
      phone: "actions",
      className: "w-10",
      cell: (b) => {
        const scanRow = scannedRefMap.get(b.reference_number);
        if (!scanRow) return null;
        return (
          <Button
            variant="ghost"
            size="icon"
            aria-label={factoryProductionText("factory-production.removeScan", {
              reference_number: String(b.reference_number),
            })}
            onClick={() => removeScan(scanRow.id)}
            disabled={removePending}
            data-testid={`button-remove-scan-${scanRow.id}`}
          >
            <X className="h-4 w-4 text-muted-foreground" />
          </Button>
        );
      },
    },
  ];
}

export const DailyScanContent = memo(function DailyScanContent({
  allDone,
  removePending,
  removeScan,
  scanned,
  scannedKg,
  scannedRefMap,
  selectedDate,
  setShowScanned,
  showScanned,
  totalBales,
  unscanned,
}: { removePending: boolean } & Pick<
  ReturnType<typeof useDailyScanState>,
  | "allDone"
  | "removeScan"
  | "scanned"
  | "scannedKg"
  | "scannedRefMap"
  | "selectedDate"
  | "setShowScanned"
  | "showScanned"
  | "totalBales"
  | "unscanned"
>) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="space-y-4">
      {/* ── All-done banner ── */}
      {allDone && (
        <div className="daily-scan-success flex items-center gap-2 rounded-md border border-success-soft-border bg-success-soft px-4 py-3 text-sm text-success-soft-foreground">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {tNode("factory-production.allBalesVerifiedFor", { totalBales, selectedDate: formatDisplay(selectedDate) })}
        </div>
      )}

      {/* ── Unscanned section (top) ── */}
      {unscanned.length > 0 && (
        <div className="space-y-2">
          <UnverifiedBalesRemainingSection unscanned={unscanned} />
          <DataTable
            wrapperClassName="daily-scan-table"
            columns={baleColumns<UnscannedBale>(false)}
            rows={unscanned}
            rowKey={(b) => b.id}
            rowProps={(b) => ({ "data-testid": `row-unscanned-bale-${b.id}` })}
          />
        </div>
      )}

      {/* ── Scanned section (bottom, collapsible) ── */}
      {scanned.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowScanned((v) => !v)}
            className="daily-scan-scanned-toggle flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
            data-testid="button-toggle-scanned-section"
          >
            {showScanned ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            <CheckCircle2 className="h-4 w-4 text-success-soft-foreground" />
            {tNode("factory-production.scannedBalesKg", { count: scanned.length, scannedKg: formatNumber(scannedKg) })}
          </button>

          {showScanned && (
            <DataTable
              wrapperClassName="daily-scan-table daily-scan-table-completed opacity-80"
              columns={scannedBaleColumns({ scannedRefMap, removeScan, removePending })}
              rows={scanned}
              rowKey={(b) => b.id}
              rowProps={(b) => ({ "data-testid": `row-scanned-bale-${b.id}` })}
            />
          )}
        </div>
      )}
    </div>
  );
});

function UnverifiedBalesRemainingSection({ unscanned }: { unscanned: DayBale[] }) {
  const { tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="daily-scan-alert flex items-center gap-2">
      <AlertCircle className="h-4 w-4 text-warning-soft-foreground shrink-0" />
      <span className="text-sm font-medium">
        {tNode("factory-production.unverifiedBalesRemaining", { count: unscanned.length })}
      </span>
    </div>
  );
}
