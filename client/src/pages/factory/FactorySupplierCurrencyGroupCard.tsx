// Extracted from ./FactorySupplierStatement.tsx
import { Info } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { CurrencyGroup } from "./factory-suppliers/factorySupplierTypes";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatNumber } from "@/lib/formatNumber";
import {
  getRowTotalOwed,
  rowCommissionDisplay,
  rowUsesCanonical,
  type StatementRow,
} from "./useFactorySupplierStatementState";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";

const containerColumns = defineLoadedTableColumns(
  ["container", "date", "origin", "status", "kg", "rate", "goodsValue"] as const,
  {
    container: "Container",
    date: "Date",
    origin: "Origin",
    status: "Status",
    kg: "Kg",
    rate: "Rate",
    goodsValue: "Goods Value",
  },
  {
    container: "text",
    date: "date",
    origin: "text",
    status: "text",
    kg: "number",
    rate: "number",
    goodsValue: "number",
  },
  {
    container: (row: StatementRow) => row.containerNumber ?? null,
    date: (row: StatementRow) => row.date ?? null,
    origin: (row: StatementRow) => row.origin ?? null,
    status: (row: StatementRow) => row.status ?? null,
    kg: (row: StatementRow) => row.actualReceivedKg || row.totalKg || null,
    rate: (row: StatementRow) => row.ratePerKg || null,
    goodsValue: (row: StatementRow) => row.value ?? null,
  }
);

export function FactorySupplierCurrencyGroupCard({
  group,
  formatDisplayDate,
  groupTotalValue,
  groupCommission,
  groupNetToSupplier,
  groupPaid,
  groupOutstanding,
  filterScope,
}: {
  group: CurrencyGroup;
  formatDisplayDate: (date: Date | string) => string;
  groupTotalValue: number;
  groupCommission: number;
  groupNetToSupplier: number;
  groupPaid: number;
  groupOutstanding: number;
  filterScope: string;
}) {
  const headers = useLoadedTableColumnMenus(
    group.containers as StatementRow[],
    containerColumns,
    `factory-supplier:${filterScope}:${group.currencyCode}`,
    `factory-supplier-${group.currencyCode}`
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Badge variant="secondary" data-testid={`badge-currency-${group.currencyCode}`}>
            {group.currencyCode}
          </Badge>
          Containers
        </CardTitle>
      </CardHeader>
      <CardContent>
        {headers.active && (
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>
              Showing {headers.filteredRows.length} of {group.containers.length} containers. Currency totals still cover
              the full statement.
            </span>
            <button type="button" className="underline" onClick={headers.clear}>
              Clear column filters
            </button>
          </div>
        )}
        <div
          className="mb-3 flex flex-wrap gap-1 md:hidden print:hidden"
          aria-label="Supplier statement column filters"
        >
          {containerColumns.fields.map((field) => headers.render(field, "mobile"))}
        </div>
        <div className="table-responsive">
          <Table mobileLayout="cards">
            <TableHeader className="sticky top-0 z-30 bg-background">
              <TableRow>
                <TableHead>{headers.render("container", "desktop")}</TableHead>
                <TableHead>{headers.render("date", "desktop")}</TableHead>
                <TableHead>{headers.render("origin", "desktop")}</TableHead>
                <TableHead>{headers.render("status", "desktop")}</TableHead>
                <TableHead className="text-right">{headers.render("kg", "desktop")}</TableHead>
                <TableHead className="text-right">{headers.render("rate", "desktop")}</TableHead>
                <TableHead className="text-right">
                  {headers.render("goodsValue", "desktop")}
                  <span className="block text-xs font-normal text-muted-foreground">({group.currencyCode})</span>
                </TableHead>
                <TableHead className="text-right">
                  <span className="flex items-center justify-end gap-1">
                    Commission
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Info className="h-3 w-3 text-muted-foreground cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent side="left" className="max-w-48">
                        Commission is paid to the broker — it is deducted from this supplier's net payment.
                      </TooltipContent>
                    </Tooltip>
                  </span>
                </TableHead>
                <TableHead className="text-right">
                  Total Owed
                  <span className="block text-xs font-normal text-muted-foreground">(all-in cost)</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {headers.filteredRows.map((c: StatementRow) => {
                const rowTotal = getRowTotalOwed(c);
                const isCanonical = rowUsesCanonical(c);
                const { amount: commAmt, currency: commCcy } = rowCommissionDisplay(c);
                return (
                  <TableRow key={c.id} data-testid={`row-container-${c.id}`}>
                    <TableCell className="font-mono font-medium">{c.containerNumber}</TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {c.date ? formatDisplayDate(c.date) : "—"}
                    </TableCell>
                    <TableCell>{c.origin || "—"}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{c.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {formatNumber(parseFloat(c.actualReceivedKg || c.totalKg || "0"))}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {formatNumber(parseFloat(c.ratePerKg || "0"))}
                    </TableCell>
                    {/* Goods value — never includes commission */}
                    <TableCell className="text-right font-mono font-medium">
                      {formatNumber(parseFloat(c.value))}
                    </TableCell>
                    {/* Commission — paid to broker, deducted from supplier net */}
                    <TableCell className="text-right font-mono">
                      {commAmt > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400">
                          {formatNumber(commAmt)}
                          {commCcy !== group.currencyCode && <span className="ml-1 text-xs">{commCcy}</span>}
                          <span className="block text-xs text-muted-foreground font-normal">
                            {isCanonical ? "canonical" : "est."}
                          </span>
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    {/* Total owed = finalPayableAmount (all-in) post-offload, or goods value pre-offload */}
                    <TableCell className="text-right font-mono font-medium" data-testid={`text-row-total-${c.id}`}>
                      {formatNumber(rowTotal)}
                      {isCanonical ? (
                        <span className="block text-xs text-muted-foreground font-normal">all-in</span>
                      ) : (
                        <span className="block text-xs text-muted-foreground font-normal">est.</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {headers.filteredRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="py-6 text-center text-sm text-muted-foreground">
                    No containers match these column rules.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* ── Group footer ────────────────────────────────────── */}
        <div className="mt-4 flex justify-end">
          <div className="space-y-1 text-sm text-right min-w-56">
            <div className="flex justify-between gap-8">
              <span className="text-muted-foreground">Goods Value</span>
              <span className="font-mono font-medium">
                {formatNumber(groupTotalValue)} {group.currencyCode}
              </span>
            </div>

            {groupCommission > 0 && (
              <div className="flex justify-between gap-8">
                <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                  Less: Commission
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Info className="h-3 w-3 cursor-help" />
                    </TooltipTrigger>
                    <TooltipContent side="left" className="max-w-48">
                      Paid to broker separately — deducted from this supplier's payment.
                    </TooltipContent>
                  </Tooltip>
                </span>
                <span className="font-mono text-amber-600 dark:text-amber-400">
                  −{formatNumber(groupCommission)} {group.currencyCode}
                </span>
              </div>
            )}

            <div className="flex justify-between gap-8 border-t pt-1">
              <span className="font-medium">Net Owed to Supplier</span>
              <span className="font-mono font-bold" data-testid={`text-group-net-supplier-${group.currencyCode}`}>
                {formatNumber(groupNetToSupplier)} {group.currencyCode}
              </span>
            </div>

            {groupPaid > 0 && (
              <div className="flex justify-between gap-8">
                <span className="text-muted-foreground">Less: Paid</span>
                <span className="font-mono text-green-600 dark:text-green-400">
                  −{formatNumber(groupPaid)} {group.currencyCode}
                </span>
              </div>
            )}

            <div className={`flex justify-between gap-8 ${groupPaid > 0 ? "border-t pt-1" : ""}`}>
              <span className="font-medium">Outstanding Balance</span>
              <span
                className={`font-mono font-bold ${groupOutstanding < 0 ? "text-green-600 dark:text-green-400" : ""}`}
                data-testid={`text-group-total-${group.currencyCode}`}
              >
                {formatNumber(Math.abs(groupOutstanding))} {group.currencyCode}
                {groupOutstanding < 0 && (
                  <span className="block text-xs font-normal text-green-600 dark:text-green-400">credit</span>
                )}
              </span>
            </div>
          </div>
        </div>

        <p className="text-xs text-muted-foreground mt-3">
          <span className="font-medium">Row "Total Owed"</span>: post-offload rows show the all-in backend cost (base +
          freight + OC + commission + duty). Pre-offload rows show goods value only (est.).
          <span className="ml-1 font-medium">Group totals</span> are always computed by the server. Commission is a
          broker deduction — it reduces what this supplier receives.
        </p>
      </CardContent>
    </Card>
  );
}
