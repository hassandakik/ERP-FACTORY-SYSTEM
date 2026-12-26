import { formatTrackingDay } from "@/lib/format/dates";
import {
  renderBillOfLading,
  renderAgent,
  renderTransportFee,
  renderTransporter,
  renderSentDate,
  renderDocumentReceipt,
  renderDelay,
  renderOffloadDeadline,
  renderEtaCell,
  renderShopCell,
  renderSupplierCell,
  renderContainerLink,
} from "./containerTableCells";

import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import React from "react";

import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { canEditTrackedContainer } from "./gitContainerTypes";
import { InlineDateCell } from "./InlineCells";

import { useBoundedTableRows } from "@/hooks/useBoundedTableRows";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { ContainerTableHeader, type ContainerTableProps } from "./ContainerTableHeader";
import { ContainerTruckNoCell } from "./ContainerTruckNoCell";
import { ContainerTrackingLocationCell } from "./ContainerTrackingLocationCell";
import { ContainerTrackingNotesCell } from "./ContainerTrackingNotesCell";
import { ContainerCostCells } from "./ContainerCostCells";
import { GitContainersMessage } from "@/i18n/catalog/git-containers";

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
  const displayAmount = useDisplayUsdFormatter();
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
            className="w-max min-w-full text-xs [&:not([data-mobile-cards])_tr>*:nth-child(2)]:sticky [&:not([data-mobile-cards])_tr>*:nth-child(2)]:start-0 [&:not([data-mobile-cards])_tr>*:nth-child(2)]:z-20 [&:not([data-mobile-cards])_tr>*:nth-child(2)]:shadow-[1px_0_0_hsl(var(--border))] [&:not([data-mobile-cards])_thead_tr>*:nth-child(2)]:bg-violet-700 dark:[&:not([data-mobile-cards])_thead_tr>*:nth-child(2)]:bg-card [&:not([data-mobile-cards])_tbody_tr>*:nth-child(2)]:bg-background"
            wrapperClassName="overflow-visible border-0 rounded-none"
            mobileLayout="cards"
          >
            <ContainerTableHeader colVis={colVis} renderColumnHeader={renderColumnHeader} />
            <TableBody>
              {containers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={25} className="h-32 text-center text-muted-foreground italic">
                    <GitContainersMessage k="git-containers.noActiveContainers" />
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
                    const canEditRow = canEditTrackedContainer(c, sessionCompanyId, readOnly);
                    // Use the same server-enriched date as the header filter.
                    const maxOffDate = c.maxOffloadDate;
                    const resolveBorderDate = () =>
                      colVis.borderDate && <BorderDateCell container={c} canEdit={canEditRow} />;
                    const resolveColVisSupplierRender = () => colVis.supplier && renderSupplierCell(c);
                    const resolveColVisShopName = () => colVis.shopName && renderShopCell(c, canEditRow);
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
                          {renderContainerLink(propertiesMode, sessionCompanyId, onOpenDrawer, c)}
                        </TableCell>
                        {resolveColVisSupplierRender()}
                        {colVis.company && (
                          <TableCell className="font-medium h-10">
                            <span className="truncate block max-w-[110px]" title={c.companyName}>
                              {c.companyName}
                            </span>
                          </TableCell>
                        )}
                        {resolveColVisShopName()}
                        {colVis.eta && renderEtaCell(canEditRow, c)}
                        <ContainerCostCells c={c} colVis={colVis} />
                        {colVis.truckNo && <ContainerTruckNoCell canEditRow={canEditRow} c={c} />}
                        {colVis.location && <ContainerTrackingLocationCell c={c} canEditRow={canEditRow} />}
                        {resolveBorderDate()}
                        {colVis.maxOffload && (
                          <TableCell className="h-10 font-medium">{renderOffloadDeadline(maxOffDate, c)}</TableCell>
                        )}
                        {colVis.delayed && <TableCell className="text-center h-10">{renderDelay(c)}</TableCell>}
                        {colVis.docs && (
                          <TableCell className="h-10">
                            <div className="flex justify-center">{renderDocumentReceipt(canEditRow, c)}</div>
                          </TableCell>
                        )}
                        {colVis.docsSent && (
                          <TableCell className="h-10">
                            {canEditRow ? (
                              <InlineDateCell id={c.id} field="docsSentDate" value={c.docsSentDate} />
                            ) : (
                              formatTrackingDay(c.docsSentDate)
                            )}
                          </TableCell>
                        )}
                        {colVis.transporter && <TableCell className="h-10">{renderSentDate(canEditRow, c)}</TableCell>}
                        {colVis.transportFee && (
                          <TableCell className="text-end h-10">
                            {renderTransporter(canEditRow, c, displayAmount)}
                          </TableCell>
                        )}
                        {colVis.agent && <TableCell className="h-10">{renderTransportFee(canEditRow, c)}</TableCell>}
                        {colVis.dutyFee && (
                          <TableCell className="text-end h-10">{renderAgent(canEditRow, c, displayAmount)}</TableCell>
                        )}
                        {colVis.notes && <ContainerTrackingNotesCell c={c} canEditRow={canEditRow} />}
                        {colVis.blDocs && renderBillOfLading(c, canEditRow)}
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

function BorderDateCell({
  container,
  canEdit,
}: {
  container: ContainerTableProps["containers"][number];
  canEdit: boolean;
}) {
  return (
    <TableCell className="h-10">
      {canEdit ? (
        <InlineDateCell id={container.id} field="borderDate" value={container.borderDate} />
      ) : (
        formatTrackingDay(container.borderDate)
      )}
    </TableCell>
  );
}
