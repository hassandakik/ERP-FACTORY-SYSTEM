// Extracted from ./ContainersSectionPanel.tsx
import { Fragment } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Info } from "lucide-react";
import type { ReportContainer } from "../types";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";

function ContainerCostBreakdown({
  container,
  formatAmount,
}: {
  container: ReportContainer;
  formatAmount: (value: number) => string;
}) {
  const money = (value: string) => formatAmount(parseFloat(value || "0"));
  const breakdown = container.chargeBreakdown;
  const lines = [
    ["Goods cost", container.itemsTotal],
    ["Purchase charges (freight, documents, etc.)", container.chargesTotal],
    ["Purchase grand total", container.grandTotal],
    ["Duties", breakdown.duties],
    ["Office charges", breakdown.officeCharges],
    ["Transport fees", breakdown.transportFees],
    ["Transfer charges", breakdown.transferCharges],
    ["Other offloading charges", breakdown.additionalCharges],
    ["Offloading & extras total", container.offloadingCharges],
  ] as const;
  return (
    <div className="space-y-2 text-sm">
      <div className="font-semibold">Container {container.containerNumber} — cost breakdown</div>
      <div className="space-y-1">
        {lines.map(([label, amount], index) => (
          <div
            key={label}
            className={`flex items-start justify-between gap-4 ${index === 2 || index === 8 ? "border-t pt-1 font-semibold" : ""}`}
          >
            <span className="text-muted-foreground">{label}</span>
            <span className="shrink-0 font-mono tabular-nums">{money(amount)}</span>
          </div>
        ))}
      </div>
      <div className="flex justify-between gap-4 border-t-2 pt-2 font-bold">
        <span>Total container cost</span>
        <span className="font-mono tabular-nums">{money(container.totalContainerCost)}</span>
      </div>
    </div>
  );
}

function CostBreakdownButton({
  container,
  formatAmount,
}: {
  container: ReportContainer;
  formatAmount: (value: number) => string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`View cost breakdown for container ${container.containerNumber}`}
          className="inline-flex items-center gap-1.5 font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
        >
          <span>{formatAmount(parseFloat(container.totalContainerCost || "0"))}</span>
          <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,350px)]">
        <ContainerCostBreakdown container={container} formatAmount={formatAmount} />
      </PopoverContent>
    </Popover>
  );
}

export function ContainersSectionPanelSection2({
  formatAmount,
  visibleGrandTotal,
  visibleOffloadingCharges,
  visibleContainers,
  visibleTotalCost,
  isAllCompanies,
  dateCol,
  supplierGroups,
  getDate,
  colSpan,
}: {
  formatAmount: { analytics: AnalyticsLegacyState }["analytics"]["formatAmount"];
  visibleGrandTotal: number;
  visibleOffloadingCharges: number;
  visibleContainers: ReportContainer[];
  visibleTotalCost: number;
  isAllCompanies: boolean;
  dateCol: "Offload Date" | "Import Date";
  supplierGroups: {
    supplierId: number;
    supplierName: string;
    containers: ReportContainer[];
    grandTotal: number;
    offloadingCharges: number;
    totalContainerCost: number;
  }[];
  getDate: (c: ReportContainer) => string;
  colSpan: 8 | 7;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3" data-testid="container-report-cost-summary">
        <div className="rounded-lg border p-3">
          <div className="text-xs text-muted-foreground">Purchase Grand Total</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{formatAmount(visibleGrandTotal)}</div>
        </div>
        <div className="rounded-lg border p-3">
          <div className="text-xs text-muted-foreground">Offloading & Extra Charges</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{formatAmount(visibleOffloadingCharges)}</div>
        </div>
        <div className="rounded-lg border bg-muted/30 p-3">
          <div className="text-xs text-muted-foreground">Total Container Cost ({visibleContainers.length})</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{formatAmount(visibleTotalCost)}</div>
        </div>
      </div>
      <div className="hidden md:block overflow-x-auto">
        <Table>
          <TableHeader className="sticky top-0 z-30 bg-background">
            <TableRow>
              <TableHead>Container #</TableHead>
              <TableHead>Supplier</TableHead>
              {isAllCompanies && <TableHead>Company</TableHead>}
              <TableHead>Status</TableHead>
              <TableHead>{dateCol}</TableHead>
              <TableHead className="text-right">Grand Total</TableHead>
              <TableHead className="text-right">Offloading & Extras</TableHead>
              <TableHead className="text-right">Total Container Cost</TableHead>
            </TableRow>
          </TableHeader>
          {supplierGroups.map((sg) => (
            <Fragment key={sg.supplierId}>
              <TableBody>
                {sg.containers.map((container) => (
                  <TableRow key={container.id}>
                    <TableCell className="font-mono text-sm">{container.containerNumber}</TableCell>
                    <TableCell className="text-sm">{container.supplierName}</TableCell>
                    {isAllCompanies && <TableCell className="text-sm">{container.companyName}</TableCell>}
                    <TableCell className="text-sm">{container.status}</TableCell>
                    <TableCell className="text-sm">{getDate(container)}</TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {formatAmount(parseFloat(container.grandTotal || "0"))}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {formatAmount(parseFloat(container.offloadingCharges || "0"))}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      <CostBreakdownButton container={container} formatAmount={formatAmount} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableBody>
                <TableRow className="bg-muted/40 font-semibold">
                  <TableCell colSpan={colSpan - 3} className="text-sm">
                    {sg.supplierName} — {sg.containers.length} container
                    {sg.containers.length !== 1 ? "s" : ""}
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm">{formatAmount(sg.grandTotal)}</TableCell>
                  <TableCell className="text-right font-mono text-sm">{formatAmount(sg.offloadingCharges)}</TableCell>
                  <TableCell className="text-right font-mono text-sm">{formatAmount(sg.totalContainerCost)}</TableCell>
                </TableRow>
              </TableBody>
            </Fragment>
          ))}
          <TableBody>
            <TableRow className="font-bold border-t-2">
              <TableCell colSpan={colSpan - 3}>TOTALS ({visibleContainers.length} containers)</TableCell>
              <TableCell className="text-right font-mono">{formatAmount(visibleGrandTotal)}</TableCell>
              <TableCell className="text-right font-mono">{formatAmount(visibleOffloadingCharges)}</TableCell>
              <TableCell className="text-right font-mono">{formatAmount(visibleTotalCost)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
      <div className="md:hidden space-y-3">
        {supplierGroups.map((sg) => (
          <div key={sg.supplierId} className="space-y-2">
            <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1">
              {sg.supplierName}
            </div>
            {sg.containers.map((container) => (
              <Card key={container.id}>
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-medium">{container.containerNumber}</span>
                    <span className="text-sm text-muted-foreground">{container.status}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-muted-foreground">
                      {isAllCompanies ? `${container.companyName} · ` : ""}
                      {getDate(container)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-muted-foreground">Purchase Grand Total</span>
                    <span className="font-mono">{formatAmount(parseFloat(container.grandTotal || "0"))}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="text-muted-foreground">Offloading & Extras</span>
                    <span className="font-mono">{formatAmount(parseFloat(container.offloadingCharges || "0"))}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t pt-2 text-sm">
                    <span className="font-semibold">Total Container Cost</span>
                    <span className="font-mono">
                      <CostBreakdownButton container={container} formatAmount={formatAmount} />
                    </span>
                  </div>
                </CardContent>
              </Card>
            ))}
            <Card className="bg-muted/40">
              <CardContent className="p-3 space-y-2">
                <span className="text-sm font-semibold">
                  {sg.supplierName} ({sg.containers.length})
                </span>
                <div className="flex justify-between text-xs gap-2">
                  <span>Grand Total</span>
                  <span className="font-mono">{formatAmount(sg.grandTotal)}</span>
                </div>
                <div className="flex justify-between text-xs gap-2">
                  <span>Offloading & Extras</span>
                  <span className="font-mono">{formatAmount(sg.offloadingCharges)}</span>
                </div>
                <div className="flex justify-between border-t pt-2 text-sm font-semibold gap-2">
                  <span>Total Container Cost</span>
                  <span className="font-mono">{formatAmount(sg.totalContainerCost)}</span>
                </div>
              </CardContent>
            </Card>
          </div>
        ))}
        <Card className="bg-muted/50">
          <CardContent className="p-4 space-y-2">
            <div className="font-bold text-sm">TOTALS ({visibleContainers.length} containers)</div>
            <div className="flex justify-between text-sm gap-2">
              <span>Grand Total</span>
              <span className="font-mono">{formatAmount(visibleGrandTotal)}</span>
            </div>
            <div className="flex justify-between text-sm gap-2">
              <span>Offloading & Extras</span>
              <span className="font-mono">{formatAmount(visibleOffloadingCharges)}</span>
            </div>
            <div className="flex justify-between border-t pt-2 font-bold gap-2">
              <span>Total Container Cost</span>
              <span className="font-mono">{formatAmount(visibleTotalCost)}</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
