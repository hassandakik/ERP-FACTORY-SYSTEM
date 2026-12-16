// Extracted from ./FactoryStockAllocationV5.tsx
import { Fragment } from "react";
import { openAllocationContainers, visibleAllocationProformas } from "./openAllocationDetails";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FactoryStockAllocationV5MobileList } from "./components/FactoryStockAllocationV5MobileList";
import type { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import type { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import type { useFactoryStockAllocationV5Model } from "./useFactoryStockAllocationV5Model";
import { FactoryStockAllocationV5ProformaRow } from "./FactoryStockAllocationV5ProformaRow";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { PrintAllRowsProvider } from "@/components/PrintAllRows";
import { useCardLayout } from "@/hooks/use-card-layout";
import { V5ArticleSummaryRow } from "./components/V5ArticleSummaryRow";
import { V5TotalsRow } from "./components/V5TotalsRow";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { voidAsync } from "@/lib/voidAsync";

export function FactoryStockAllocationV5Table({
  model,
  mhd,
  recordChanges,
  setLocation,
  mhdRows,
  totalProductCount,
}: {
  model: ReturnType<typeof useFactoryStockAllocationV5Model>;
  mhd: ReturnType<typeof useFactoryMhdView>;
  recordChanges: ReturnType<typeof useExistingRecordChangeAccess>;
  setLocation: (to: string) => void;
  mhdRows: ReturnType<typeof useFactoryStockAllocationV5Model>["rows"];
  /** Products behind the server totals row (every row after the toolbar, before column rules). */
  totalProductCount?: number;
}) {
  // Mount only the layout on screen; both used to be built and one hidden by CSS.
  const cardLayout = useCardLayout();
  return (
    <>
      {model.query.isLoading ? (
        <LoadingState className="m-3 sm:m-4" />
      ) : model.query.isError ? (
        <div className="p-6 flex flex-col items-center gap-4">
          <p className="text-muted-foreground text-sm">{(model.query.error as Error)?.message || "Failed to load."}</p>
          <Button variant="outline" onClick={voidAsync(() => model.query.refetch())}>
            <RefreshCw className="h-4 w-4 me-2" />
            Try Again
          </Button>
        </div>
      ) : model.rows.length === 0 ? (
        <div className="p-3 sm:p-4">
          <EmptyState title="No data found. Create a proforma with containers to use V5 stock allocation." />
        </div>
      ) : (
        <>
          {cardLayout && <FactoryStockAllocationV5MobileList model={model} />}

          {!cardLayout && (
            <div
              data-horizontal-scroll="true"
              className="hidden overflow-x-auto md:block phone-land:hidden mx-3 rounded-b-xl border border-t-0 bg-card shadow-sm sm:mx-5"
            >
              <MobileCardsTable className="w-full min-w-[1080px] table-fixed border-collapse text-sm">
                <colgroup>
                  <col style={{ width: "29%" }} />
                  <col style={{ width: "10%" }} />
                  <col style={{ width: "12%" }} />
                  <col style={{ width: "12%" }} />
                  <col style={{ width: "12%" }} />
                  <col style={{ width: "19%" }} />
                  <col style={{ width: "6%" }} />
                </colgroup>
                <thead>
                  <tr className="sticky top-0 z-30 bg-muted text-foreground">
                    <th className="sticky start-0 z-20 border-b border-e bg-muted px-4 py-3 text-start text-xs font-semibold">
                      Product
                    </th>
                    <th className="border-b border-e px-3 py-3 text-start text-xs font-semibold">Code</th>
                    <th className="px-2 py-3 text-center text-xs font-semibold border-b border-e whitespace-nowrap text-success-soft-foreground">
                      Stock Available
                    </th>
                    <th className="px-2 py-3 text-center text-xs font-semibold border-b border-e whitespace-nowrap text-warning-soft-foreground">
                      Expected to Load
                    </th>
                    <th className="px-2 py-3 text-center text-xs font-semibold border-b border-e whitespace-nowrap text-blue-600 dark:text-blue-400">
                      Total Loaded
                    </th>
                    <th className="px-2 py-3 text-center text-xs font-semibold border-b border-e whitespace-nowrap">
                      Available Balance
                    </th>
                    <th className="border-b px-2 py-3 text-center text-xs font-semibold whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                {/* A focused-proforma link scrolls to its row, so every row stays mounted then. */}
                <PrintAllRowsProvider value={model.focusProformaId != null}>
                  <DirectoryChunks
                    table
                    columns={7}
                    count={mhdRows.length}
                    render={(start, end) =>
                      mhdRows.slice(start, end).map((row, offset) => {
                        const idx = start + offset;
                        const isExpanded = model.expandedRows.has(row.articleCode);
                        const visibleProformas = visibleAllocationProformas(row.proformaDetails, model.focusProformaId);
                        return (
                          <Fragment key={row.articleCode}>
                            <V5ArticleSummaryRow
                              row={row}
                              idx={idx}
                              isExpanded={isExpanded}
                              hasDetails={visibleProformas.length > 0}
                              nameFor={mhd.nameFor}
                              onToggle={model.toggleRow}
                            />
                            {/* Expandable proforma/container detail */}
                            {isExpanded &&
                              visibleProformas.map((proforma) => {
                                const activeContainers = openAllocationContainers(proforma);
                                const isFocused = model.focusProformaId === proforma.proformaId;
                                const isFirstFocused = isFocused && !model.firstMatchRef.current;
                                return (
                                  <FactoryStockAllocationV5ProformaRow
                                    key={`${row.articleCode}-p${proforma.proformaId}`}
                                    isFirstFocused={isFirstFocused}
                                    model={model}
                                    isFocused={isFocused}
                                    proforma={proforma}
                                    recordChanges={recordChanges}
                                    setLocation={setLocation}
                                    activeContainers={activeContainers}
                                  />
                                );
                              })}
                          </Fragment>
                        );
                      })
                    }
                  />
                </PrintAllRowsProvider>
                <tbody>
                  {model.totals && (
                    <V5TotalsRow totals={model.totals} productCount={totalProductCount ?? model.rows.length} />
                  )}
                </tbody>
              </MobileCardsTable>
            </div>
          )}
        </>
      )}
    </>
  );
}
