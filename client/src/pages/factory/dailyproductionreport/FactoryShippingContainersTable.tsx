import type { DisplayRow } from "@/pages/factory/factoryshippingcontainers/types";
import { formatTrackingDay } from "@/lib/format/dates";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { formatProjectedUsd } from "@/lib/usdReportProjection";
// Extracted from ./FactoryShippingContainers.tsx
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { MessageCircle, Trash2, Check, CheckCircle2, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { INV_LEFT, ShippingStatusBadge, stickyCellBase } from "../factoryshippingcontainers/utils";
import { DocIndicator } from "../factoryshippingcontainers/components/DocIndicator";
import { EditableCellInput } from "../factoryshippingcontainers/components/EditableCellInput";
import { DateCellInput } from "../factoryshippingcontainers/components/DateCellInput";
import type { FactoryShippingContainersModel } from "./FactoryShippingContainersModel";
import { ShippingContainerHeadings } from "./ShippingContainerHeadings";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  factoryProductionCatalog,
  factoryProductionText,
  FactoryProductionMessage,
} from "@/i18n/catalog/factory-production";

const deleteRowButton = (id: number) => ({
  "aria-label": factoryProductionText("factory-production.delete"),
  "data-testid": `button-delete-row-${id}`,
});

export function FactoryShippingContainersTable({ m }: { m: FactoryShippingContainersModel }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <Table
      mobileLayout="cards"
      data-mobile-card-density="compact"
      className="text-xs md:min-w-[1100px] [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:h-9 [&_th]:px-2.5 [&_th]:py-1.5"
      wrapperClassName="overflow-x-auto"
    >
      <ShippingContainerHeadings {...{ m }} />
      <TableBody>
        {m.isLoading ? (
          <TableRow>
            <TableCell colSpan={18} className="text-center py-10 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mx-auto" />
            </TableCell>
          </TableRow>
        ) : m.tableRowCount === 0 ? (
          <TableRow>
            <TableCell colSpan={18} className="text-center py-10 text-muted-foreground">
              {m.allDisplayRows.length === 0
                ? t("factory-production.noActiveRecords")
                : t("factory-production.noRecordsMatchThe")}
            </TableCell>
          </TableRow>
        ) : (
          m.visibleRows.map((r) => (
            <TableRow
              key={r.id}
              className="border-border/40 hover:bg-blue-500/[0.035] dark:hover:bg-blue-400/[0.055]"
              data-testid={`row-record-${r.id}`}
            >
              {renderInvoiceCells(m, r)}
              {renderStatusCell(m, r)}
              {m.colVis.containerNumber && (
                <TableCell className={cn(stickyCellBase, "shipping-sticky")} style={{ left: m.containerLeft }}>
                  <EditableCellInput
                    value={r.containerNumber || ""}
                    placeholder={t("factory-production.enter")}
                    onSave={(v) => m.syncOrderMutation.mutate({ id: r.id, patch: { containerNumber: v || null } })}
                    testId={`cell-container-${r.id}`}
                    saving={m.syncOrderMutation.isPending}
                  />
                </TableCell>
              )}

              {m.colVis.destination && (
                <TableCell>
                  <EnterDestinationSection r={r} m={m} />
                </TableCell>
              )}

              {renderTransitDates(m, r)}
              {m.colVis.shippingCo && (
                <TableCell>
                  <EditableCellInput
                    value={r.shippingCompany || ""}
                    placeholder={t("factory-production.enterCompany")}
                    onSave={(v) => m.syncOrderMutation.mutate({ id: r.id, patch: { shippingCompany: v || null } })}
                    testId={`cell-shipping-${r.id}`}
                  />
                </TableCell>
              )}

              {m.colVis.documents && (
                <TableCell>
                  <DocIndicator count={r.documentCount} onClick={() => m.setDocsRowId(r.id)} />
                </TableCell>
              )}

              {m.colVis.containerCost && (
                <TableCell className="text-xs whitespace-nowrap font-medium">
                  {r.grandTotal ? (
                    <ShippingCostAmount value={r.grandTotal} />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              )}

              {m.colVis.ciNumber && (
                <TableCell>
                  <EditableCellInput
                    value={r.ciNumber || ""}
                    placeholder={t("factory-production.enterCi")}
                    onSave={(v) => m.patchRowMutation.mutate({ id: r.id, patch: { ciNumber: v || null } })}
                    testId={`cell-ci-${r.id}`}
                  />
                </TableCell>
              )}

              {m.colVis.note && (
                <TableCell>
                  <EditableCellInput
                    value={r.note || ""}
                    placeholder={t("factory-production.addNote")}
                    onSave={(v) => m.patchRowMutation.mutate({ id: r.id, patch: { note: v || null } })}
                    testId={`cell-note-${r.id}`}
                  />
                </TableCell>
              )}

              {m.colVis.anything && (
                <TableCell>
                  <EditableCellInput
                    value={r.anything || ""}
                    placeholder={t("factory-production.typeAnything")}
                    onSave={(v) => m.patchRowMutation.mutate({ id: r.id, patch: { anything: v || null } })}
                    testId={`cell-anything-${r.id}`}
                  />
                </TableCell>
              )}

              {renderShippingActions(m, r)}
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

function ShippingCostAmount({ value }: { value: string | number | null }) {
  const projection = useUsdReportProjection();
  return (
    <span className="shipping-cost">
      {formatProjectedUsd(projection, value, 0, projection.currencyCode === "USD" ? 3 : 2)}
    </span>
  );
}
function renderInvoiceCells(
  m: FactoryShippingContainersModel,
  r: FactoryShippingContainersModel["visibleRows"][number]
) {
  return (
    <>
      {m.colVis.orderDate && (
        <TableCell className="text-xs whitespace-nowrap">{formatTrackingDay(r.orderDate)}</TableCell>
      )}

      {/* Sticky: Invoice # */}
      {m.colVis.invoiceNumber && (
        <TableCell className={cn(stickyCellBase, "shipping-sticky")} style={{ left: INV_LEFT }}>
          <span className="font-mono font-medium text-xs whitespace-nowrap">{r.invoiceNumber}</span>
        </TableCell>
      )}

      {/* Sticky: Client */}
      {m.colVis.clientName && (
        <TableCell
          className={cn(stickyCellBase, "shipping-sticky font-medium text-xs max-w-[144px] truncate")}
          style={{ left: m.clientLeft }}
          title={r.clientName || ""}
        >
          {r.clientName || "—"}
        </TableCell>
      )}
    </>
  );
}
function renderStatusCell(m: FactoryShippingContainersModel, r: FactoryShippingContainersModel["visibleRows"][number]) {
  return (
    <>
      {m.colVis.status && (
        <TableCell>
          <button
            className="focus:outline-hidden"
            title={factoryProductionText("factory-production.openOrder")}
            onClick={() => {
              if (!r.customerOrderId) return;
              if (r.status === "FINALIZED") {
                m.navigate(`/factory/sales/invoices/${r.customerOrderId}`);
              } else {
                m.navigate(`/factory/sales/pending-invoices/${r.customerOrderId}/verify`);
              }
            }}
            data-testid={`button-status-${r.id}`}
          >
            <ShippingStatusBadge status={r.status} />
          </button>
        </TableCell>
      )}

      {/* Sticky: Container # */}
    </>
  );
}
function renderTransitDates(
  m: FactoryShippingContainersModel,
  r: FactoryShippingContainersModel["visibleRows"][number]
) {
  return (
    <>
      {m.colVis.eta && (
        <TableCell>
          {r._trackedEta ? (
            <span
              className="text-xs text-blue-600 dark:text-blue-400 font-medium whitespace-nowrap"
              title={factoryProductionText("factory-production.autoFromTracking")}
            >
              {formatTrackingDay(r._trackedEta)}
            </span>
          ) : (
            <DateCellInput
              value={r.eta || ""}
              placeholder={factoryProductionText("factory-production.setEta")}
              onSave={(v) => m.patchRowMutation.mutate({ id: r.id, patch: { eta: v || null } })}
              testId={`cell-eta-${r.id}`}
            />
          )}
        </TableCell>
      )}

      {m.colVis.arrived && (
        <TableCell>
          <DateCellInput
            value={r.containerArrivedDate || ""}
            placeholder={factoryProductionText("factory-production.notArrived")}
            onSave={(v) => m.patchRowMutation.mutate({ id: r.id, patch: { containerArrivedDate: v || null } })}
            testId={`cell-arrived-${r.id}`}
          />
        </TableCell>
      )}

      {m.colVis.finalized && (
        <TableCell className="whitespace-nowrap">
          {r.finalizedDate ? (
            <span className="shipping-date shipping-date-complete">
              <CheckCircle2 className="me-1 h-3 w-3" /> {formatTrackingDay(r.finalizedDate)}
            </span>
          ) : (
            <span className="shipping-date shipping-date-pending">
              <FactoryProductionMessage k="factory-production.notFinalized" />
            </span>
          )}
        </TableCell>
      )}
    </>
  );
}

function renderShippingActions(
  m: FactoryShippingContainersModel,
  r: FactoryShippingContainersModel["visibleRows"][number]
) {
  return (
    <>
      {" "}
      {m.colVis.whatsapp && (
        <TableCell>
          <Button
            size="sm"
            variant="outline"
            className="border-success-soft-border text-success-soft-foreground whitespace-nowrap"
            onClick={() => m.setWaRowId(r.id)}
            data-testid={`button-prepare-wa-${r.id}`}
          >
            <MessageCircle className="h-3.5 w-3.5 me-1" /> <FactoryProductionMessage k="factory-production.prepare" />
          </Button>
        </TableCell>
      )}
      {m.colVis.done && (
        <TableCell>
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="outline"
              onClick={() => m.setPendingDoneId(r.id)}
              data-testid={`button-mark-done-${r.id}`}
            >
              <Check className="h-3.5 w-3.5 me-1" /> <FactoryProductionMessage k="factory-production.done" />
            </Button>
            <Button size="icon" variant="ghost" onClick={() => m.setPendingDeleteId(r.id)} {...deleteRowButton(r.id)}>
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        </TableCell>
      )}
    </>
  );
}

function EnterDestinationSection({ r, m }: { r: DisplayRow; m: FactoryShippingContainersModel }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <EditableCellInput
      value={r.destination || ""}
      placeholder={t("factory-production.enterDestination")}
      onSave={(v) => m.syncOrderMutation.mutate({ id: r.id, patch: { destination: v || null } })}
      testId={`cell-destination-${r.id}`}
    />
  );
}
