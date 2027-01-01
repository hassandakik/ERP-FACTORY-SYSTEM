// Columns of the active shipping containers table (./FactoryShippingContainersTable.tsx).
import type { CSSProperties, ReactNode } from "react";
import { Check, CheckCircle2, MessageCircle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DataTableColumn, DataTableColumnInput } from "@/components/ui/data-table";
import { cn } from "@/lib/utils";
import { formatTrackingDay } from "@/lib/format/dates";
import type { DisplayRow } from "@/pages/factory/factoryshippingcontainers/types";
import { factoryProductionText } from "@/i18n/catalog/factory-production";
import { INV_LEFT, ShippingStatusBadge, stickyCellBase, stickyHeadBase } from "../factoryshippingcontainers/utils";
import { DocIndicator } from "../factoryshippingcontainers/components/DocIndicator";
import { EditableCellInput } from "../factoryshippingcontainers/components/EditableCellInput";
import { DateCellInput } from "../factoryshippingcontainers/components/DateCellInput";
import type { FactoryShippingContainersModel } from "./FactoryShippingContainersModel";

type Translate = typeof factoryProductionText;
type ShippingColumn = DataTableColumnInput<DisplayRow>;

export interface ShippingColumnContext {
  m: FactoryShippingContainersModel;
  t: Translate;
  /** Tablet and desktop keep the invoice, client and container columns in view; phone cards do not scroll. */
  pinned: boolean;
  renderCost: (value: string | number) => ReactNode;
}

/** A column that stays in view while the table scrolls sideways. */
function pinnedColumn(
  pinned: boolean,
  left: number,
  width: string,
  cell: { className?: string; title?: (row: DisplayRow) => string } = {}
): Pick<DataTableColumn<DisplayRow>, "headerClassName" | "headerProps" | "cellProps"> {
  const style: CSSProperties | undefined = pinned ? { left } : undefined;
  return {
    headerClassName: cn(stickyHeadBase, "shipping-sticky"),
    headerProps: { style: { left, minWidth: width, width } },
    cellProps: (row) => ({
      className: cn(pinned && stickyCellBase, pinned && "shipping-sticky", cell.className),
      style,
      title: cell.title?.(row),
    }),
  };
}

function identityColumns({ m, t, pinned }: ShippingColumnContext): ShippingColumn[] {
  return [
    m.colVis.orderDate && {
      id: "orderDate",
      header: t("factory-production.orderDate"),
      headerClassName: "w-20 min-w-[80px]",
      className: "whitespace-nowrap",
      cell: (r) => formatTrackingDay(r.orderDate),
    },
    m.colVis.invoiceNumber && {
      id: "invoiceNumber",
      header: t("factory-production.invoice"),
      phone: "title",
      ...pinnedColumn(pinned, INV_LEFT, "130px"),
      cell: (r) => <span className="font-mono font-medium text-xs whitespace-nowrap">{r.invoiceNumber}</span>,
    },
    m.colVis.clientName && {
      id: "clientName",
      header: t("factory-production.client"),
      ...pinnedColumn(pinned, m.clientLeft, "144px", {
        className: "font-medium text-xs max-w-[144px] truncate",
        title: (r) => r.clientName || "",
      }),
      cell: (r) => r.clientName || "—",
    },
    m.colVis.status && {
      id: "status",
      header: t("factory-production.status"),
      headerClassName: "w-24 min-w-[96px]",
      cell: (r) => (
        <button
          className="focus:outline-hidden"
          title={t("factory-production.openOrder")}
          onClick={() => {
            if (!r.customerOrderId) return;
            if (r.status === "FINALIZED") m.navigate(`/factory/sales/invoices/${r.customerOrderId}`);
            else m.navigate(`/factory/sales/pending-invoices/${r.customerOrderId}/verify`);
          }}
          data-testid={`button-status-${r.id}`}
        >
          <ShippingStatusBadge status={r.status} />
        </button>
      ),
    },
    m.colVis.containerNumber && {
      id: "containerNumber",
      header: t("factory-production.container"),
      ...pinnedColumn(pinned, m.containerLeft, "120px"),
      cell: (r) => (
        <EditableCellInput
          value={r.containerNumber || ""}
          placeholder={t("factory-production.enter")}
          onSave={(v) => m.syncOrderMutation.mutate({ id: r.id, patch: { containerNumber: v || null } })}
          testId={`cell-container-${r.id}`}
          saving={m.syncOrderMutation.isPending}
        />
      ),
    },
    m.colVis.destination && {
      id: "destination",
      header: t("factory-production.destination"),
      headerClassName: "min-w-[120px]",
      cell: (r) => (
        <EditableCellInput
          value={r.destination || ""}
          placeholder={t("factory-production.enterDestination")}
          onSave={(v) => m.syncOrderMutation.mutate({ id: r.id, patch: { destination: v || null } })}
          testId={`cell-destination-${r.id}`}
        />
      ),
    },
  ];
}

function transitColumns({ m, t }: ShippingColumnContext): ShippingColumn[] {
  return [
    m.colVis.eta && {
      id: "eta",
      header: "ETA",
      headerClassName: "min-w-[100px]",
      cell: (r) =>
        r._trackedEta ? (
          <span
            className="text-xs text-brand-soft-foreground font-medium whitespace-nowrap"
            title={t("factory-production.autoFromTracking")}
          >
            {formatTrackingDay(r._trackedEta)}
          </span>
        ) : (
          <DateCellInput
            value={r.eta || ""}
            placeholder={t("factory-production.setEta")}
            onSave={(v) => m.patchRowMutation.mutate({ id: r.id, patch: { eta: v || null } })}
            testId={`cell-eta-${r.id}`}
          />
        ),
    },
    m.colVis.arrived && {
      id: "arrived",
      header: t("factory-production.arrived2"),
      headerClassName: "min-w-[90px]",
      cell: (r) => (
        <DateCellInput
          value={r.containerArrivedDate || ""}
          placeholder={t("factory-production.notArrived")}
          onSave={(v) => m.patchRowMutation.mutate({ id: r.id, patch: { containerArrivedDate: v || null } })}
          testId={`cell-arrived-${r.id}`}
        />
      ),
    },
    m.colVis.finalized && {
      id: "finalized",
      header: t("factory-production.finalized"),
      headerClassName: "min-w-[90px]",
      className: "whitespace-nowrap",
      cell: (r) => {
        if (r.finalizedDate)
          return (
            <span className="shipping-date shipping-date-complete">
              <CheckCircle2 className="me-1 h-3 w-3" /> {formatTrackingDay(r.finalizedDate)}
            </span>
          );
        return <span className="shipping-date shipping-date-pending">{t("factory-production.notFinalized")}</span>;
      },
    },
    m.colVis.shippingCo && {
      id: "shippingCo",
      header: t("factory-production.shippingCo"),
      headerClassName: "min-w-[110px]",
      cell: (r) => (
        <EditableCellInput
          value={r.shippingCompany || ""}
          placeholder={t("factory-production.enterCompany")}
          onSave={(v) => m.syncOrderMutation.mutate({ id: r.id, patch: { shippingCompany: v || null } })}
          testId={`cell-shipping-${r.id}`}
        />
      ),
    },
  ];
}

function paperworkColumns({ m, t, renderCost }: ShippingColumnContext): ShippingColumn[] {
  return [
    m.colVis.documents && {
      id: "documents",
      header: t("factory-production.documents"),
      headerClassName: "min-w-[90px]",
      cell: (r) => <DocIndicator count={r.documentCount} onClick={() => m.setDocsRowId(r.id)} />,
    },
    m.colVis.containerCost && {
      id: "containerCost",
      header: t("factory-production.containerCost2"),
      headerClassName: "min-w-[100px]",
      className: "whitespace-nowrap font-medium",
      cell: (r) => (r.grandTotal ? renderCost(r.grandTotal) : <span className="text-muted-foreground">—</span>),
    },
    m.colVis.ciNumber && {
      id: "ciNumber",
      header: t("factory-production.ciNo"),
      headerClassName: "min-w-[100px]",
      cell: (r) => (
        <EditableCellInput
          value={r.ciNumber || ""}
          placeholder={t("factory-production.enterCi")}
          onSave={(v) => m.patchRowMutation.mutate({ id: r.id, patch: { ciNumber: v || null } })}
          testId={`cell-ci-${r.id}`}
        />
      ),
    },
    m.colVis.note && {
      id: "note",
      header: t("factory-production.note"),
      headerClassName: "min-w-[110px]",
      cell: (r) => (
        <EditableCellInput
          value={r.note || ""}
          placeholder={t("factory-production.addNote")}
          onSave={(v) => m.patchRowMutation.mutate({ id: r.id, patch: { note: v || null } })}
          testId={`cell-note-${r.id}`}
        />
      ),
    },
    m.colVis.anything && {
      id: "anything",
      header: t("factory-production.anything"),
      headerClassName: "min-w-[150px]",
      cell: (r) => (
        <EditableCellInput
          value={r.anything || ""}
          placeholder={t("factory-production.typeAnything")}
          onSave={(v) => m.patchRowMutation.mutate({ id: r.id, patch: { anything: v || null } })}
          testId={`cell-anything-${r.id}`}
        />
      ),
    },
  ];
}

function actionColumns({ m, t }: ShippingColumnContext): ShippingColumn[] {
  return [
    m.colVis.whatsapp && {
      id: "whatsapp",
      header: t("factory-production.whatsapp"),
      headerClassName: "min-w-[90px]",
      phone: "actions",
      cell: (r) => (
        <Button
          size="sm"
          variant="outline"
          className="border-success-soft-border text-success-soft-foreground whitespace-nowrap"
          onClick={() => m.setWaRowId(r.id)}
          data-testid={`button-prepare-wa-${r.id}`}
        >
          <MessageCircle className="h-3.5 w-3.5 me-1" /> {t("factory-production.prepare")}
        </Button>
      ),
    },
    m.colVis.done && {
      id: "done",
      header: t("factory-production.done"),
      headerClassName: "min-w-[80px]",
      phone: "actions",
      cell: (r) => (
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            onClick={() => m.setPendingDoneId(r.id)}
            data-testid={`button-mark-done-${r.id}`}
          >
            <Check className="h-3.5 w-3.5 me-1" /> {t("factory-production.done")}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => m.setPendingDeleteId(r.id)}
            aria-label={t("factory-production.delete")}
            data-testid={`button-delete-row-${r.id}`}
          >
            <Trash2 className="h-3.5 w-3.5 text-destructive" />
          </Button>
        </div>
      ),
    },
  ];
}

export function shippingContainerColumns(context: ShippingColumnContext): ShippingColumn[] {
  return [
    ...identityColumns(context),
    ...transitColumns(context),
    ...paperworkColumns(context),
    ...actionColumns(context),
  ];
}
