import React from "react";
import { Link } from "wouter";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { fmtDate, canEditTrackedContainer } from "./gitContainerTypes";
import {
  EtaCell,
  InlineTextCell,
  InlineDateCell,
  InlineNumberCell,
  InlineTransporterCell,
  InlineBoolCell,
} from "./InlineCells";
import { cn } from "@/lib/utils";
import { gitContainerDetailPath } from "./gitTrackingPatchUrl";
import { useBoundedTableRows } from "@/hooks/useBoundedTableRows";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { ContainerTableHeader, type ContainerTableProps } from "./ContainerTableHeader";
import { ContainerTruckNoCell } from "./ContainerTruckNoCell";
import { ContainerTrackingLocationCell } from "./ContainerTrackingLocationCell";
import { ContainerTrackingNotesCell } from "./ContainerTrackingNotesCell";

const TRACKING_ROW_HEIGHT = 40;

export function ContainerTable({
  containers,
  colVis,
  sessionCompanyId,
  readOnly = false,
  propertiesMode = false,
  onOpenDrawer,
  printRef,
  renderColumnHeader,
}: ContainerTableProps) {
  const isPhone = useErpPhoneLayout();
  const virtualRows = useBoundedTableRows({
    rowCount: containers.length,
    rowHeight: TRACKING_ROW_HEIGHT,
    minimumRows: 100,
    overscan: 16,
    // Phone cards have variable heights, so the fixed-height spacer window does not apply.
    enabled: !isPhone,
  });
  const visibleContainers = React.useMemo(
    () => containers.slice(virtualRows.startIndex, virtualRows.endIndex),
    [containers, virtualRows.endIndex, virtualRows.startIndex]
  );
  return (
    <div className="rounded-xl border border-border/80 bg-card h-full flex flex-col shadow-sm overflow-clip dark:border-violet-500/20">
      <div
        ref={virtualRows.scrollRef}
        data-horizontal-scroll="true"
        className="min-w-0 w-full flex-1 overflow-auto custom-scrollbar relative"
      >
        <div
          ref={printRef as React.RefObject<HTMLDivElement>}
          className={isPhone ? "min-w-0 w-full" : "w-max min-w-full"}
        >
          {/* The container number stays in view while the wide table scrolls sideways (the page
              column scrolls it); the narrow row-number column slides under it. The card layout
              on phones is left alone. */}
          <Table
            className="w-max min-w-full text-xs [&:not([data-mobile-cards])_tr>*:nth-child(2)]:sticky [&:not([data-mobile-cards])_tr>*:nth-child(2)]:left-0 [&:not([data-mobile-cards])_tr>*:nth-child(2)]:z-20 [&:not([data-mobile-cards])_tr>*:nth-child(2)]:shadow-[1px_0_0_hsl(var(--border))] [&:not([data-mobile-cards])_thead_tr>*:nth-child(2)]:bg-teal-800 dark:[&:not([data-mobile-cards])_thead_tr>*:nth-child(2)]:bg-teal-950 [&:not([data-mobile-cards])_tbody_tr>*:nth-child(2)]:bg-background"
            wrapperClassName="overflow-visible border-0 rounded-none"
            mobileLayout="cards"
          >
            <ContainerTableHeader colVis={colVis} renderColumnHeader={renderColumnHeader} />
            <TableBody>
              {containers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={25} className="h-32 text-center text-muted-foreground italic">
                    No active containers found matching filters.
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {virtualRows.topSpacerHeight > 0 && (
                    <TableRow aria-hidden="true" data-testid="tracking-virtual-spacer-top">
                      <TableCell
                        colSpan={25}
                        className="p-0 border-0"
                        style={{ height: virtualRows.topSpacerHeight }}
                      />
                    </TableRow>
                  )}
                  {visibleContainers.map((c, visibleIndex) => {
                    const idx = virtualRows.startIndex + visibleIndex;
                    const freight = parseFloat(c.poFreight ?? "0");
                    const canEditRow = canEditTrackedContainer(c, sessionCompanyId, readOnly);
                    const transUpper = (c.transporter ?? "").toUpperCase();
                    const transDays = transUpper.includes("FARHAT") || transUpper.includes("CONTINENTAL") ? 11 : 14;
                    const maxOffDate = c.borderDate
                      ? (() => {
                          const d = new Date(c.borderDate);
                          d.setDate(d.getDate() + transDays);
                          return d.toISOString().slice(0, 10);
                        })()
                      : null;
                    return (
                      <TableRow
                        key={c.id}
                        className="cursor-pointer group hover:bg-muted/50 transition-colors border-b last:border-0"
                        onClick={() => onOpenDrawer(c)}
                        data-testid={`row-container-${c.id}`}
                      >
                        <TableCell
                          className="text-center text-muted-foreground font-mono text-[11px] h-10 select-none"
                          data-mobile-cell="hidden"
                        >
                          {idx + 1}
                        </TableCell>
                        <TableCell className="font-mono font-bold text-[11px] h-10">
                          {propertiesMode && sessionCompanyId === null ? (
                            <button
                              type="button"
                              className="text-foreground hover:text-primary hover:underline underline-offset-2 transition-colors"
                              onClick={(event) => {
                                event.stopPropagation();
                                onOpenDrawer(c);
                              }}
                              data-testid={`link-container-${c.id}`}
                              title={`View tracking details for ${c.containerNumber}`}
                            >
                              {c.containerNumber}
                            </button>
                          ) : (
                            <Link
                              href={gitContainerDetailPath(c.id, propertiesMode)}
                              className="text-foreground hover:text-primary hover:underline underline-offset-2 transition-colors"
                              onClick={(event) => event.stopPropagation()}
                              data-testid={`link-container-${c.id}`}
                              title={`Open container ${c.containerNumber}`}
                            >
                              {c.containerNumber}
                            </Link>
                          )}
                        </TableCell>
                        {colVis.supplier && (
                          <TableCell className="text-muted-foreground h-10">
                            <span className="truncate block max-w-[90px]" title={c.supplierName ?? ""}>
                              {c.supplierCode || "—"}
                            </span>
                          </TableCell>
                        )}
                        {colVis.company && (
                          <TableCell className="font-medium h-10">
                            <span className="truncate block max-w-[110px]" title={c.companyName}>
                              {c.companyName}
                            </span>
                          </TableCell>
                        )}
                        {colVis.shopName && (
                          <TableCell className="h-10">
                            <span className="truncate block max-w-[90px]" title={c.shopName ?? ""}>
                              {canEditRow ? (
                                <InlineTextCell id={c.id} field="shopName" value={c.shopName} width="90px" />
                              ) : (
                                c.shopName || "—"
                              )}
                            </span>
                          </TableCell>
                        )}
                        {colVis.eta && (
                          <TableCell className="h-10">
                            {canEditRow ? <EtaCell container={c} /> : fmtDate(c.eta)}
                          </TableCell>
                        )}
                        {colVis.cost && (
                          <TableCell className="text-right font-mono text-muted-foreground h-10">
                            {c.grandTotal ? `$${Number(c.grandTotal).toLocaleString()}` : "—"}
                          </TableCell>
                        )}
                        {colVis.freight && (
                          <TableCell className="text-right font-mono text-muted-foreground h-10">
                            {freight > 0 ? `$${freight.toLocaleString()}` : "—"}
                          </TableCell>
                        )}
                        {colVis.truckNo && <ContainerTruckNoCell canEditRow={canEditRow} c={c} />}
                        {colVis.location && <ContainerTrackingLocationCell c={c} canEditRow={canEditRow} />}
                        {colVis.borderDate && (
                          <TableCell className="h-10">
                            {canEditRow ? (
                              <InlineDateCell id={c.id} field="borderDate" value={c.borderDate} />
                            ) : (
                              fmtDate(c.borderDate)
                            )}
                          </TableCell>
                        )}
                        {colVis.maxOffload && (
                          <TableCell className="h-10 font-medium">
                            {maxOffDate ? (
                              <span className={cn(c.isOverdue && "text-red-600")}>{fmtDate(maxOffDate)}</span>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        )}
                        {colVis.delayed && (
                          <TableCell className="text-center h-10">
                            {c.daysDelayed && c.daysDelayed > 0 ? (
                              <span className="px-1.5 py-0.5 bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 rounded-md font-bold">
                                {c.daysDelayed}d
                              </span>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        )}
                        {colVis.docs && (
                          <TableCell className="h-10">
                            <div className="flex justify-center">
                              {canEditRow ? (
                                <InlineBoolCell id={c.id} field="docReceived" value={c.docReceived} />
                              ) : c.docReceived ? (
                                "✅"
                              ) : (
                                "❌"
                              )}
                            </div>
                          </TableCell>
                        )}
                        {colVis.docsSent && (
                          <TableCell className="h-10">
                            {canEditRow ? (
                              <InlineDateCell id={c.id} field="docsSentDate" value={c.docsSentDate} />
                            ) : (
                              fmtDate(c.docsSentDate)
                            )}
                          </TableCell>
                        )}
                        {colVis.transporter && (
                          <TableCell className="h-10">
                            {canEditRow ? (
                              <InlineTransporterCell id={c.id} value={c.transporter} />
                            ) : (
                              c.transporter || "—"
                            )}
                          </TableCell>
                        )}
                        {colVis.transportFee && (
                          <TableCell className="text-right h-10">
                            {canEditRow ? (
                              <InlineNumberCell id={c.id} field="transportFee" value={c.transportFee} width="70px" />
                            ) : c.transportFee ? (
                              `$${Number(c.transportFee).toLocaleString()}`
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        )}
                        {colVis.agent && (
                          <TableCell className="h-10">
                            {canEditRow ? (
                              <InlineTextCell id={c.id} field="agent" value={c.agent} width="80px" />
                            ) : (
                              c.agent || "—"
                            )}
                          </TableCell>
                        )}
                        {colVis.dutyFee && (
                          <TableCell className="text-right h-10">
                            {canEditRow ? (
                              <InlineNumberCell id={c.id} field="dutyFee" value={c.dutyFee} width="70px" />
                            ) : c.dutyFee ? (
                              `$${Number(c.dutyFee).toLocaleString()}`
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        )}
                        {colVis.notes && <ContainerTrackingNotesCell c={c} canEditRow={canEditRow} />}
                        {colVis.blDocs && (
                          <TableCell className="h-10">
                            <span className="truncate block max-w-[110px]" title={c.blDocs ?? ""}>
                              {canEditRow ? (
                                <InlineTextCell id={c.id} field="blDocs" value={c.blDocs} width="110px" />
                              ) : (
                                c.blDocs || "—"
                              )}
                            </span>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                  {virtualRows.bottomSpacerHeight > 0 && (
                    <TableRow aria-hidden="true" data-testid="tracking-virtual-spacer-bottom">
                      <TableCell
                        colSpan={25}
                        className="p-0 border-0"
                        style={{ height: virtualRows.bottomSpacerHeight }}
                      />
                    </TableRow>
                  )}
                </>
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
