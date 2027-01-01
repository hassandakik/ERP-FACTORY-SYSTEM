import type { PosContainerRow } from "./usePOSContainerTrackingStateHelpers";
// Extracted from ./POSContainerTracking.tsx to keep that module under the source-size cap.
import type { ReactNode } from "react";
import { COLUMN_DEFS, type ColumnKey } from "./usePOSContainerTrackingStateHelpers";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { daysSincePortDeparture } from "./portDeparture";
import { PortDepartureDateCell, supplierLabel } from "./usePOSContainerTrackingState";
import { usePOSContainerTrackingState2 } from "./usePOSContainerTrackingState2";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function POSContainerTrackingSection({
  departureEditorProps,
  renderColumnFilter,
  error,
  formatDisplayDate,
  hasActiveFilters,
  isColumnVisible,
  isError,
  isLoading,
  setLocation,
  todayISO,
  visibleContainers,
}: Pick<
  ReturnType<typeof usePOSContainerTrackingState2>,
  | "departureEditorProps"
  | "error"
  | "formatDisplayDate"
  | "hasActiveFilters"
  | "isColumnVisible"
  | "isError"
  | "isLoading"
  | "setLocation"
  | "todayISO"
  | "visibleContainers"
> & { renderColumnFilter: (field: ColumnKey) => ReactNode }) {
  const { t } = useModuleTranslation(posCatalog);
  const cells = containerCells({ departureEditorProps, formatDisplayDate, setLocation, todayISO });

  return (
    <div
      className="pos-container-table hidden min-h-[320px] flex-1 overflow-auto md:block phone-land:hidden"
      data-table-scroll-region
    >
      {isLoading ? (
        <div className="space-y-2 p-4">
          {Array.from({ length: 7 }).map((_, index) => (
            <Skeleton key={index} className="h-10 w-full" />
          ))}
        </div>
      ) : isError ? (
        <div className="flex min-h-52 items-center justify-center p-6 text-center">
          <div>
            <p className="font-medium">{t("pos.pOSContainerTrackingSection.couldNotLoadContainers")}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {error instanceof Error ? error.message : t("pos.unknownError")}
            </p>
          </div>
        </div>
      ) : (
        <DataTable
          mobileLayout="scroll"
          className="md:min-w-[1120px]"
          columns={COLUMN_DEFS.filter((column) => isColumnVisible(column.key)).map(({ key, label }) => ({
            id: key,
            header: label,
            headerMenu: renderColumnFilter(key),
            headerClassName: "whitespace-nowrap",
            ...cells[key],
            className: cn("whitespace-nowrap", cells[key].className),
          }))}
          rows={visibleContainers}
          rowKey={(container) => container.id}
          rowProps={(container) => ({
            className: "h-11 transition-colors hover:bg-muted/40",
            "data-testid": `row-pos-container-${container.id}`,
          })}
          emptyMessage={hasActiveFilters ? t("pos.noContainersMatchThe") : t("pos.noActiveContainersFor")}
        />
      )}
    </div>
  );
}

type ContainerCell = Pick<DataTableColumn<PosContainerRow>, "cell" | "cellProps"> & { className?: string };

/** What each column shows of a container. */
function containerCells({
  departureEditorProps,
  formatDisplayDate,
  setLocation,
  todayISO,
}: Pick<
  ReturnType<typeof usePOSContainerTrackingState2>,
  "departureEditorProps" | "formatDisplayDate" | "setLocation" | "todayISO"
>): Record<ColumnKey, ContainerCell> {
  return {
    container: {
      cell: (container) => (
        <button
          type="button"
          onClick={() => setLocation(`/pos-containers/${container.id}`)}
          className="font-mono font-semibold text-primary underline-offset-4 hover:underline"
          data-testid={`link-pos-container-${container.id}`}
        >
          {container.containerNumber}
        </button>
      ),
    },
    supplier: { cell: supplierLabel, className: "font-medium" },
    status: {
      cell: (container) => (
        <Badge variant="outline" className="pos-container-status">
          {container.status}
        </Badge>
      ),
    },
    eta: { cell: (container) => (container.eta ? formatDisplayDate(container.eta) : "—") },
    portDeparture: {
      cell: (container) => (
        <PortDepartureDateCell container={container} todayISO={todayISO} {...departureEditorProps(container)} />
      ),
    },
    daysSinceDeparture: {
      cell: (container) => daysSincePortDeparture(container.portDepartureDate, todayISO) ?? "—",
      className: "tabular-nums",
      cellProps: (container) => ({ "data-testid": `days-since-port-departure-${container.id}` }),
    },
    truck: { cell: (container) => container.numberPlate || "—", className: "font-mono" },
    location: { cell: (container) => container.trackingLocation || "—" },
    agent: { cell: (container) => container.agent || "—" },
    transporter: { cell: (container) => container.transporter || "—" },
    docs: { cell: (container) => <DocumentsReceived received={container.docReceived} /> },
    docsSent: {
      cell: (container) =>
        container.docsSentDate ? (
          formatDisplayDate(container.docsSentDate)
        ) : container.docReceived ? (
          <DocumentsNotSent />
        ) : (
          "—"
        ),
    },
  };
}

function DocumentsReceived({ received }: { received: PosContainerRow["docReceived"] }) {
  const { t } = useModuleTranslation(posCatalog);
  return received ? (
    <Badge variant="success" className="hover:bg-success-soft">
      {t("pos.pOSContainerTrackingSection.received")}
    </Badge>
  ) : (
    <Badge variant="secondary">{t("pos.pOSContainerTrackingSection.pending")}</Badge>
  );
}

function DocumentsNotSent() {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <Badge variant="warning" className="hover:bg-warning-soft">
      {t("pos.pOSContainerTrackingSection.notSent")}
    </Badge>
  );
}
