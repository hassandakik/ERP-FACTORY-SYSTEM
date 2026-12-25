// Extracted from ./ContainersSectionPanel.tsx
import { useMemo } from "react";
import { DirectoryChunks } from "@/components/DirectoryChunks";
import { useCardLayout } from "@/hooks/use-card-layout";
import { MOBILE_QUERY } from "@/lib/breakpoints";
import { ContainerCostCardItem, ContainerCostTableRow } from "./ContainerReportCostItems";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ReportContainer } from "../types";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { analyticsCatalog } from "@/i18n/catalog/analytics";

export interface SupplierGroup {
  supplierId: number;
  supplierName: string;
  containers: ReportContainer[];
  grandTotal: number;
  offloadingCharges: number;
  totalContainerCost: number;
}
export type CostRow = { kind: "container"; container: ReportContainer } | { kind: "subtotal"; group: SupplierGroup };
export type CostCard = CostRow | { kind: "header"; group: SupplierGroup };

export function ContainerReportCostSummary({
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
  supplierGroups: SupplierGroup[];
  getDate: (c: ReportContainer) => string;
  colSpan: 8 | 7;
}) {
  const { t, tNode } = useModuleTranslation(analyticsCatalog);
  // Only the layout on screen is mounted, and its rows mount in nearby chunks:
  // each container row carries a cost-breakdown popover, and a long period can
  // list hundreds of containers. Totals above and below still cover them all.
  const cardLayout = useCardLayout(MOBILE_QUERY);
  const rows = useMemo(
    () =>
      supplierGroups.flatMap((group): CostRow[] => [
        ...group.containers.map((container) => ({ kind: "container" as const, container })),
        { kind: "subtotal" as const, group },
      ]),
    [supplierGroups]
  );
  const cards = useMemo(
    () =>
      supplierGroups.flatMap((group): CostCard[] => [
        { kind: "header" as const, group },
        ...group.containers.map((container) => ({ kind: "container" as const, container })),
        { kind: "subtotal" as const, group },
      ]),
    [supplierGroups]
  );
  const itemProps = { isAllCompanies, colSpan, getDate, formatAmount };
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3" data-testid="container-report-cost-summary">
        <div className="rounded-lg border p-3">
          <div className="text-xs text-muted-foreground">{t("analytics.purchaseGrandTotal")}</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{formatAmount(visibleGrandTotal)}</div>
        </div>
        <div className="rounded-lg border p-3">
          <div className="text-xs text-muted-foreground">{t("analytics.offloadingExtra")}</div>
          <div className="mt-1 text-lg font-semibold tabular-nums">{formatAmount(visibleOffloadingCharges)}</div>
        </div>
        <div className="rounded-lg border bg-muted/30 p-3">
          <div className="text-xs text-muted-foreground">
            {tNode("analytics.totalContainerCostText", { count: visibleContainers.length })}
          </div>
          <div className="mt-1 text-lg font-bold tabular-nums">{formatAmount(visibleTotalCost)}</div>
        </div>
      </div>
      {!cardLayout && (
        <div className="overflow-x-auto">
          <Table mobileLayout="cards">
            <ContainerTableHeader isAllCompanies={isAllCompanies} dateCol={dateCol} />
            <DirectoryChunks
              table
              columns={colSpan}
              count={rows.length}
              render={(start, end) =>
                rows
                  .slice(start, end)
                  .map((item) => (
                    <ContainerCostTableRow
                      key={item.kind === "container" ? item.container.id : "subtotal-" + item.group.supplierId}
                      item={item}
                      {...itemProps}
                    />
                  ))
              }
            />
            <TableBody>
              <TableRow className="font-bold border-t-2">
                <TableCell colSpan={colSpan - 3}>
                  {tNode("analytics.totalsContainers", { count: visibleContainers.length })}
                </TableCell>
                <TableCell className="text-end font-mono">{formatAmount(visibleGrandTotal)}</TableCell>
                <TableCell className="text-end font-mono">{formatAmount(visibleOffloadingCharges)}</TableCell>
                <TableCell className="text-end font-mono">{formatAmount(visibleTotalCost)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
      {cardLayout && (
        <div className="space-y-3">
          <DirectoryChunks
            count={cards.length}
            chunkClassName="space-y-2"
            render={(start, end) =>
              cards
                .slice(start, end)
                .map((item) => (
                  <ContainerCostCardItem
                    key={item.kind === "container" ? item.container.id : item.kind + "-" + item.group.supplierId}
                    item={item}
                    {...itemProps}
                  />
                ))
            }
          />
          <Card className="bg-muted/50">
            <CardContent className="p-4 space-y-2">
              <div className="font-bold text-sm">
                {tNode("analytics.totalsContainers", { count: visibleContainers.length })}
              </div>
              <div className="flex justify-between text-sm gap-2">
                <span>{t("analytics.grandTotal")}</span>
                <span className="font-mono">{formatAmount(visibleGrandTotal)}</span>
              </div>
              <div className="flex justify-between text-sm gap-2">
                <span>{t("analytics.offloadingExtras")}</span>
                <span className="font-mono">{formatAmount(visibleOffloadingCharges)}</span>
              </div>
              <div className="flex justify-between border-t pt-2 font-bold gap-2">
                <span>{t("analytics.totalContainerCostLabel")}</span>
                <span className="font-mono">{formatAmount(visibleTotalCost)}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function ContainerTableHeader({
  isAllCompanies,
  dateCol,
}: {
  isAllCompanies: boolean;
  dateCol: "Offload Date" | "Import Date";
}) {
  const { t } = useModuleTranslation(analyticsCatalog);
  return (
    <TableHeader className="sticky top-0 z-30 bg-background">
      <TableRow>
        <TableHead>{t("analytics.container")}</TableHead>
        <TableHead>{t("analytics.supplier")}</TableHead>
        {isAllCompanies && <TableHead>{t("analytics.company")}</TableHead>}
        <TableHead>{t("analytics.status")}</TableHead>
        <TableHead>{dateCol}</TableHead>
        <TableHead className="text-end">{t("analytics.grandTotal")}</TableHead>
        <TableHead className="text-end">{t("analytics.offloadingExtras")}</TableHead>
        <TableHead className="text-end">{t("analytics.totalContainerCostLabel")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}
