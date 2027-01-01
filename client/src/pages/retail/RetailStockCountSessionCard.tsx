import type { ClientErrorLike } from "@/lib/clientError";
import { formatDateTime } from "@/lib/format";
import { Lock, Play, RotateCcw, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { confirmDestructive } from "@/components/ConfirmHost";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PhoneFilterRow } from "@/components/ui/phone-filter-row";
import { cn } from "@/lib/utils";
import { LINE_STATUS_LABELS, STATUS_LABELS, statusClass } from "./useRetailStockCountState";
import { RetailStockCountSection } from "./RetailStockCountCardSection";
import type { RetailStockCountSession, RetailStockCountSessionLine } from "@/pages/pos/retailTypes";
import type { UseMutationResult } from "@tanstack/react-query";
import type { Dispatch, SetStateAction, RefObject } from "react";
import { countLineColumns, type CountLineDisplay } from "./RetailStockCountLineColumns";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";
import { voidAsync } from "@/lib/voidAsync";

const readOnlyLineColumns = defineLoadedTableColumns(
  ["product", "color", "size", "barcode", "expected", "counted", "difference", "status", "notes"] as const,
  {
    get product() {
      return retailText("retail.product");
    },
    get color() {
      return retailText("retail.color");
    },
    get size() {
      return retailText("retail.size");
    },
    get barcode() {
      return retailText("retail.barcode");
    },
    get expected() {
      return retailText("retail.expected");
    },
    get counted() {
      return retailText("retail.counted");
    },
    get difference() {
      return retailText("retail.difference");
    },
    get status() {
      return retailText("retail.status");
    },
    get notes() {
      return retailText("retail.notes");
    },
  },
  {
    product: "text",
    color: "text",
    size: "text",
    barcode: "text",
    expected: "number",
    counted: "number",
    difference: "number",
    status: "text",
    notes: "text",
  },
  {
    product: (line: CountLineDisplay) => [line.name, line.brand, line.code].filter(Boolean).join(" · "),
    color: (line: CountLineDisplay) => line.color || null,
    size: (line: CountLineDisplay) => line.size || null,
    barcode: (line: CountLineDisplay) => line.barcode || null,
    expected: (line: CountLineDisplay) => String(line.expectedQuantity),
    counted: (line: CountLineDisplay) => (line.countedQuantity === null ? null : String(line.countedQuantity)),
    difference: (line: CountLineDisplay) => (line.difference === null ? null : String(line.difference)),
    status: (line: CountLineDisplay) => line.statusLabel,
    notes: (line: CountLineDisplay) => line.notes || null,
  }
);

export function RetailStockCountSessionCard({
  session,
  canChangeCounts,
  transitionMutation,
  setFinalizeOpen,
  canCount,
  scanMutation,
  scanRef,
  scanText,
  setScanText,
  lines,
  lineMutation,
}: {
  session: RetailStockCountSession;
  canChangeCounts: boolean;
  transitionMutation: UseMutationResult<
    { session: RetailStockCountSession },
    ClientErrorLike,
    { action: "start" | "review" | "recount" | "cancel" },
    unknown
  >;
  setFinalizeOpen: Dispatch<SetStateAction<boolean>>;
  canCount: boolean;
  scanMutation: UseMutationResult<{ session: RetailStockCountSession }, ClientErrorLike, string, unknown>;
  scanRef: RefObject<HTMLInputElement | null>;
  scanText: string;
  setScanText: Dispatch<SetStateAction<string>>;
  lines: RetailStockCountSessionLine[];
  lineMutation: UseMutationResult<
    RetailStockCountSession,
    ClientErrorLike,
    { line: RetailStockCountSessionLine; countedQuantity?: number; recountRequired?: boolean; notes?: string },
    unknown
  >;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const readOnly = session.status === "finalized" || session.status === "canceled";
  const displaySource: CountLineDisplay[] = lines.map((line) => ({
    ...line,
    difference:
      line.countedQuantity === null ? null : Number((line.countedQuantity - line.expectedQuantity).toFixed(6)),
    statusLabel: LINE_STATUS_LABELS[line.status],
  }));
  const lineHeaders = useLoadedTableColumnMenus(
    displaySource,
    readOnlyLineColumns,
    `retail-stock-count-lines:${session.id}:${session.status}`,
    "retail-stock-count-lines"
  );
  const displayedLines = readOnly ? lineHeaders.filteredRows : displaySource;
  const renderCardContent = () => (
    <CardContent className="space-y-3">
      {readOnly && (
        <>
          {lineHeaders.active && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>
                {tNode("retail.retailStockCountSessionCard.showingOfFinalizedCountLinesSession", {
                  count: displayedLines.length,
                  count2: displaySource.length,
                })}
              </span>
              <button type="button" className="underline" onClick={lineHeaders.clear}>
                {t("retail.retailStockCountSessionCard.clearColumnFilters")}
              </button>
            </div>
          )}
          <PhoneFilterRow
            menus={lineHeaders}
            className="md:hidden"
            aria-label={t("retail.retailStockCountSessionCard.finalizedStockCountLineFilters")}
          />
        </>
      )}
      <DataTable
        columns={countLineColumns({
          header: (field) => (readOnly ? lineHeaders.render(field, "desktop") : readOnlyLineColumns.labels[field]),
          canCount,
          canChangeRecount: canRecount(canChangeCounts, session),
          lineMutation,
        })}
        rows={displayedLines}
        rowKey={(line) => line.id}
        rowProps={() => ({ "data-testid": "stock-count-line" })}
        emptyMessage={isReadOnly(readOnly)}
      />
      {readOnly && !lines.length && (
        <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t("retail.retailStockCountSessionCard.noLinesYetSendTheDraft")}
        </div>
      )}
      {session.status === "finalized" && <FinalizedCountNotice session={session} />}
    </CardContent>
  );
  return (
    <Card>
      <CardHeader className="space-y-3 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-lg">
            <span data-no-translate>{session.code}</span>
            <span className={cn("rounded-full px-2 py-0.5 text-xs font-normal", statusClass(session.status))}>
              {STATUS_LABELS[session.status] ?? session.status}
            </span>
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            {canChangeCounts && session.status === "draft" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => transitionMutation.mutate({ action: "start" })}
                disabled={transitionMutation.isPending}
                data-testid="stock-count-start"
              >
                <Play className="me-1 h-3.5 w-3.5" /> {t("retail.retailStockCountSessionCard.startCounting")}
              </Button>
            )}
            {canChangeCounts && session.status === "counting" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => transitionMutation.mutate({ action: "review" })}
                disabled={transitionMutation.isPending}
                data-testid="stock-count-review"
              >
                {t("retail.retailStockCountSessionCard.sendToReview")}
              </Button>
            )}
            {canReviewCounts(canChangeCounts, session) && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => transitionMutation.mutate({ action: "recount" })}
                disabled={transitionMutation.isPending}
                data-testid="stock-count-recount"
              >
                <RotateCcw className="me-1 h-3.5 w-3.5" /> {t("retail.retailStockCountSessionCard.recountFlagged")}
              </Button>
            )}
            {canChangeSession(canChangeCounts, session) && (
              <>
                <Button size="sm" onClick={() => setFinalizeOpen(true)} data-testid="stock-count-finalize-open">
                  <Lock className="me-1 h-3.5 w-3.5" /> {t("retail.retailStockCountSessionCard.finalize")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={voidAsync(async () => {
                    if (await confirmDestructive(t("retail.confirm"))) transitionMutation.mutate({ action: "cancel" });
                  })}
                  disabled={transitionMutation.isPending}
                  data-testid="stock-count-cancel"
                >
                  <Undo2 className="me-1 h-3.5 w-3.5" /> {t("retail.retailStockCountSessionCard.cancel")}
                </Button>
              </>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-sm border p-2">
            <div className="text-muted-foreground">{t("retail.retailStockCountSessionCard.lines")}</div>
            <strong>{session.lineCount}</strong>
          </div>
          <div className="rounded-sm border p-2">
            <div className="text-muted-foreground">{t("retail.retailStockCountSessionCard.counted")}</div>
            <strong>
              {session.countedLineCount}
              {getUncountedLines(session)}
            </strong>
          </div>
          <div className="rounded-sm border p-2">
            <div className="text-muted-foreground">{t("retail.retailStockCountSessionCard.variance")}</div>
            <strong className={session.varianceQuantityTotal !== 0 ? "text-warning-soft-foreground" : ""}>
              {session.varianceQuantityTotal} · {session.varianceValueTotal}
            </strong>
          </div>
          <div className="rounded-sm border p-2">
            <div className="text-muted-foreground">{t("retail.retailStockCountSessionCard.unexpected")}</div>
            <strong>{session.unexpectedLineCount}</strong>
          </div>
        </div>
        {canCount && (
          <RetailStockCountSection
            scanMutation={scanMutation}
            scanRef={scanRef}
            scanText={scanText}
            setScanText={setScanText}
          />
        )}
      </CardHeader>
      {renderCardContent()}
    </Card>
  );
}
function canRecount(canChangeCounts: boolean, session: RetailStockCountSession) {
  return canChangeCounts && session.status !== "finalized" && session.status !== "canceled";
}

function canChangeSession(canChangeCounts: boolean, session: RetailStockCountSession) {
  return canChangeCounts && session.status !== "finalized" && session.status !== "canceled";
}

function canReviewCounts(canChangeCounts: boolean, session: RetailStockCountSession) {
  return canChangeCounts && (session.status === "review" || session.status === "counting");
}

function isReadOnly(readOnly: boolean) {
  return readOnly ? retailText("retail.noFinalizedCountLines") : retailText("retail.noLinesYetSend");
}

function getUncountedLines(session: RetailStockCountSession) {
  return session.uncountedLineCount > 0 ? ` · ${session.uncountedLineCount} uncounted` : "";
}

function FinalizedCountNotice({ session }: { session: RetailStockCountSession }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);
  return (
    <div className="rounded-lg border bg-muted/30 p-3 text-sm" data-testid="stock-count-finalized">
      {t("retail.retailStockCountSessionCard.finalized")}{" "}
      {session.finalizedAt ? formatDateTime(session.finalizedAt) : ""}{" "}
      {tNode("retail.retailStockCountSessionCard.movementsWrittenToTheLedger", {
        movementCount: session.movementCount ?? session.countedLineCount,
      })}
      {!!session.varianceLineCount && ` ${t("retail.varianceLines", { varianceLineCount: session.varianceLineCount })}`}
      .
    </div>
  );
}
