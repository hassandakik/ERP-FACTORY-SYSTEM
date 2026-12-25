import { formatTrackingDay } from "@/lib/format/dates";
import type { EnrichedContainerRow } from "./gitContainerTypes";
import { Link } from "wouter";
import { TableCell } from "@/components/ui/table";
import { EtaCell, InlineTextCell, InlineNumberCell, InlineTransporterCell, InlineBoolCell } from "./InlineCells";
import { cn } from "@/lib/utils";
import { gitContainerDetailPath } from "./gitTrackingPatchUrl";

export function renderBillOfLading(c: EnrichedContainerRow, canEditRow: boolean) {
  return (
    <TableCell className="h-10">
      <span className="truncate block max-w-[110px]" title={c.blDocs ?? ""}>
        {canEditRow ? <InlineTextCell id={c.id} field="blDocs" value={c.blDocs} width="110px" /> : c.blDocs || "—"}
      </span>
    </TableCell>
  );
}

export function renderAgent(
  canEditRow: boolean,
  c: EnrichedContainerRow,
  displayAmount: (
    amount: number | string | null | undefined,
    minimumFractionDigits?: number,
    maximumFractionDigits?: number
  ) => string
) {
  return canEditRow ? (
    <InlineNumberCell id={c.id} field="dutyFee" value={c.dutyFee} width="70px" />
  ) : c.dutyFee ? (
    displayAmount(c.dutyFee, 0, 2)
  ) : (
    "—"
  );
}

export function renderTransportFee(canEditRow: boolean, c: EnrichedContainerRow) {
  return canEditRow ? <InlineTextCell id={c.id} field="agent" value={c.agent} width="80px" /> : c.agent || "—";
}

export function renderTransporter(
  canEditRow: boolean,
  c: EnrichedContainerRow,
  displayAmount: (
    amount: number | string | null | undefined,
    minimumFractionDigits?: number,
    maximumFractionDigits?: number
  ) => string
) {
  return canEditRow ? (
    <InlineNumberCell id={c.id} field="transportFee" value={c.transportFee} width="70px" />
  ) : c.transportFee ? (
    displayAmount(c.transportFee, 0, 2)
  ) : (
    "—"
  );
}

export function renderSentDate(canEditRow: boolean, c: EnrichedContainerRow) {
  return canEditRow ? <InlineTransporterCell id={c.id} value={c.transporter} /> : c.transporter || "—";
}

export function renderDocumentReceipt(canEditRow: boolean, c: EnrichedContainerRow) {
  return canEditRow ? (
    <InlineBoolCell id={c.id} field="docReceived" value={c.docReceived} />
  ) : c.docReceived ? (
    "✅"
  ) : (
    "❌"
  );
}

export function renderDelay(c: EnrichedContainerRow) {
  return c.daysDelayed && c.daysDelayed > 0 ? (
    <span className="px-1.5 py-0.5 bg-destructive-soft text-destructive-soft-foreground rounded-md font-bold">
      {c.daysDelayed}d
    </span>
  ) : (
    "—"
  );
}

export function renderOffloadDeadline(maxOffDate: string | null, c: EnrichedContainerRow) {
  return maxOffDate ? (
    <span className={cn(c.isOverdue && "text-destructive-soft-foreground")}>{formatTrackingDay(maxOffDate)}</span>
  ) : (
    "—"
  );
}

export function renderEtaCell(canEditRow: boolean, c: EnrichedContainerRow) {
  return <TableCell className="h-10">{canEditRow ? <EtaCell container={c} /> : formatTrackingDay(c.eta)}</TableCell>;
}

export function renderShopCell(c: EnrichedContainerRow, canEditRow: boolean) {
  return (
    <TableCell className="h-10">
      <span className="truncate block max-w-[90px]" title={c.shopName ?? ""}>
        {canEditRow ? <InlineTextCell id={c.id} field="shopName" value={c.shopName} width="90px" /> : c.shopName || "—"}
      </span>
    </TableCell>
  );
}

export function renderSupplierCell(c: EnrichedContainerRow) {
  return (
    <TableCell className="text-muted-foreground h-10">
      <span className="truncate block max-w-[90px]" title={c.supplierName ?? ""}>
        {c.supplierCode || "—"}
      </span>
    </TableCell>
  );
}

export function renderContainerLink(
  propertiesMode: boolean,
  sessionCompanyId: number | null,
  onOpenDrawer: (c: EnrichedContainerRow) => void,
  c: EnrichedContainerRow
) {
  return propertiesMode && sessionCompanyId === null ? (
    <button
      type="button"
      className="text-foreground hover:text-primary hover:underline underline-offset-2 transition-colors"
      onClick={(event) => {
        event.stopPropagation();
        onOpenDrawer(c);
      }}
      data-testid={`link-container-${c.id}`}
    >
      {c.containerNumber}
    </button>
  ) : (
    <Link
      href={gitContainerDetailPath(c.id, propertiesMode)}
      className="text-foreground hover:text-primary hover:underline underline-offset-2 transition-colors"
      onClick={(event) => event.stopPropagation()}
      data-testid={`link-container-${c.id}`}
    >
      {c.containerNumber}
    </Link>
  );
}
