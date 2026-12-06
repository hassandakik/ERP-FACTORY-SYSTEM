// Extracted from ./ContainerReportCostSummary.tsx
// Rows and phone cards of the Container Report cost summary, one component
// each so the summary itself stays a layout shell.
import { CostBreakdownButton } from "./ContainerCostBreakdown";
import { Card, CardContent } from "@/components/ui/card";
import { TableCell, TableRow } from "@/components/ui/table";
import type { ReportContainer } from "../types";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import type { CostCard, CostRow } from "./ContainerReportCostSummary";

interface CostItemProps {
  isAllCompanies: boolean;
  colSpan: 8 | 7;
  getDate: (c: ReportContainer) => string;
  formatAmount: AnalyticsLegacyState["formatAmount"];
}

export function ContainerCostTableRow({
  item,
  isAllCompanies,
  colSpan,
  getDate,
  formatAmount,
}: CostItemProps & { item: CostRow }) {
  return item.kind === "container" ? (
    <TableRow key={item.container.id}>
      <TableCell className="font-mono text-sm">{item.container.containerNumber}</TableCell>
      <TableCell className="text-sm">{item.container.supplierName}</TableCell>
      {isAllCompanies && <TableCell className="text-sm">{item.container.companyName}</TableCell>}
      <TableCell className="text-sm">{item.container.status}</TableCell>
      <TableCell className="text-sm">{getDate(item.container)}</TableCell>
      <TableCell className="text-right font-mono text-sm">
        {formatAmount(parseFloat(item.container.grandTotal || "0"))}
      </TableCell>
      <TableCell className="text-right font-mono text-sm">
        {formatAmount(parseFloat(item.container.offloadingCharges || "0"))}
      </TableCell>
      <TableCell className="text-right font-mono text-sm">
        <CostBreakdownButton container={item.container} formatAmount={formatAmount} />
      </TableCell>
    </TableRow>
  ) : (
    <TableRow key={"subtotal-" + item.group.supplierId} className="bg-muted/40 font-semibold">
      <TableCell colSpan={colSpan - 3} className="text-sm">
        {item.group.supplierName} — {item.group.containers.length} container
        {item.group.containers.length !== 1 ? "s" : ""}
      </TableCell>
      <TableCell className="text-right font-mono text-sm">{formatAmount(item.group.grandTotal)}</TableCell>
      <TableCell className="text-right font-mono text-sm">{formatAmount(item.group.offloadingCharges)}</TableCell>
      <TableCell className="text-right font-mono text-sm">{formatAmount(item.group.totalContainerCost)}</TableCell>
    </TableRow>
  );
}

export function ContainerCostCardItem({
  item,
  isAllCompanies,
  getDate,
  formatAmount,
}: CostItemProps & { item: CostCard }) {
  return item.kind === "header" ? (
    <div
      key={"header-" + item.group.supplierId}
      className="pt-1 text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1"
    >
      {item.group.supplierName}
    </div>
  ) : item.kind === "container" ? (
    <Card key={item.container.id}>
      <CardContent className="p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono font-medium">{item.container.containerNumber}</span>
          <span className="text-sm text-muted-foreground">{item.container.status}</span>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">
            {isAllCompanies ? `${item.container.companyName} · ` : ""}
            {getDate(item.container)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">Purchase Grand Total</span>
          <span className="font-mono">{formatAmount(parseFloat(item.container.grandTotal || "0"))}</span>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">Offloading & Extras</span>
          <span className="font-mono">{formatAmount(parseFloat(item.container.offloadingCharges || "0"))}</span>
        </div>
        <div className="flex items-center justify-between gap-2 border-t pt-2 text-sm">
          <span className="font-semibold">Total Container Cost</span>
          <span className="font-mono">
            <CostBreakdownButton container={item.container} formatAmount={formatAmount} />
          </span>
        </div>
      </CardContent>
    </Card>
  ) : (
    <Card key={"subtotal-" + item.group.supplierId} className="bg-muted/40">
      <CardContent className="p-3 space-y-2">
        <span className="text-sm font-semibold">
          {item.group.supplierName} ({item.group.containers.length})
        </span>
        <div className="flex justify-between text-xs gap-2">
          <span>Grand Total</span>
          <span className="font-mono">{formatAmount(item.group.grandTotal)}</span>
        </div>
        <div className="flex justify-between text-xs gap-2">
          <span>Offloading & Extras</span>
          <span className="font-mono">{formatAmount(item.group.offloadingCharges)}</span>
        </div>
        <div className="flex justify-between border-t pt-2 text-sm font-semibold gap-2">
          <span>Total Container Cost</span>
          <span className="font-mono">{formatAmount(item.group.totalContainerCost)}</span>
        </div>
      </CardContent>
    </Card>
  );
}
