import { CheckCircle2, XCircle } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { defineLoadedTableColumns, useLoadedTableColumnMenus } from "@/hooks/useLoadedTableColumnMenus";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { cn } from "@/lib/utils";
import { fmtD, getRealRowBg, parseNum } from "./helpers";
import { gitFlatFields, gitFlatKinds, gitFlatLabels, gitFlatValues, gitDetailTotals } from "./gitFlatHeaders";
import type { EnrichedContainerApi } from "./types";

const columns = defineLoadedTableColumns(gitFlatFields, gitFlatLabels, gitFlatKinds, gitFlatValues);

export function GitDetailFlatTable({ rows, scope }: { rows: EnrichedContainerApi[]; scope: string }) {
  const formatUsd = useDisplayUsdFormatter();
  const isPhone = useErpPhoneLayout();
  const menu = useLoadedTableColumnMenus(rows, columns, scope, "git-flat");
  const filtered = menu.filteredRows;
  const totals = gitDetailTotals(filtered);

  return (
    <section aria-label="GIT flat table">
      {(isPhone || menu.active) && (
        <div className="mb-2 flex flex-wrap items-center gap-1 print:hidden" aria-label="Flat table column controls">
          {isPhone && gitFlatFields.map((field) => <span key={field}>{menu.render(field, "mobile")}</span>)}
          {menu.active && (
            <Button size="sm" variant="ghost" onClick={menu.clear}>
              Clear column filters
            </Button>
          )}
        </div>
      )}
      <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card/85 shadow-sm">
        <Table
          className="text-xs whitespace-nowrap [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide"
          mobileLayout="cards"
        >
          <TableHeader>
            <TableRow className="bg-muted/70">
              <TableHead>{isPhone ? gitFlatLabels.container : menu.render("container", "desktop")}</TableHead>
              <TableHead className="text-end">Amount</TableHead>
              <TableHead>{isPhone ? gitFlatLabels.company : menu.render("company", "desktop")}</TableHead>
              <TableHead>{isPhone ? gitFlatLabels.eta : menu.render("eta", "desktop")}</TableHead>
              <TableHead>{isPhone ? gitFlatLabels.truck : menu.render("truck", "desktop")}</TableHead>
              <TableHead>{isPhone ? gitFlatLabels.location : menu.render("location", "desktop")}</TableHead>
              <TableHead>{isPhone ? gitFlatLabels.border : menu.render("border", "desktop")}</TableHead>
              <TableHead>{isPhone ? gitFlatLabels.maxOffload : menu.render("maxOffload", "desktop")}</TableHead>
              <TableHead className="text-center">
                {isPhone ? gitFlatLabels.docs : menu.render("docs", "desktop")}
              </TableHead>
              <TableHead>{isPhone ? gitFlatLabels.transporter : menu.render("transporter", "desktop")}</TableHead>
              <TableHead className="text-end">Fee</TableHead>
              <TableHead>{isPhone ? gitFlatLabels.agent : menu.render("agent", "desktop")}</TableHead>
              <TableHead className="text-end">Duty</TableHead>
              <TableHead>Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={14} className="py-8 text-center">
                  No containers match the current filters.
                </TableCell>
              </TableRow>
            )}
            {filtered.map((r) => (
              <TableRow
                key={r.id}
                className={cn("transition-colors hover:bg-violet-500/10", getRealRowBg(r))}
                data-testid={`row-git-${r.containerNumber}`}
              >
                <TableCell className="font-mono font-semibold">{r.containerNumber}</TableCell>
                <TableCell className="text-end font-medium">{formatUsd(parseNum(r.grandTotal), 2)}</TableCell>
                <TableCell>{gitFlatValues.company(r)}</TableCell>
                <TableCell>{fmtD(gitFlatValues.eta(r))}</TableCell>
                <TableCell className="font-mono">{r.numberPlate ?? "—"}</TableCell>
                <TableCell>{r.trackingLocation ?? "—"}</TableCell>
                <TableCell>{fmtD(gitFlatValues.border(r))}</TableCell>
                <TableCell className={cn(r.isOverdue ? "text-destructive-soft-foreground font-bold" : "")}>
                  {fmtD(gitFlatValues.maxOffload(r))}
                  {r.daysDelayed ? (
                    <span className="ms-1 text-destructive-soft-foreground text-[11px]">+{r.daysDelayed}d</span>
                  ) : null}
                </TableCell>
                <TableCell className="text-center">
                  {r.docReceived ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-success-soft-foreground mx-auto" aria-label="Yes" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-destructive-soft-foreground mx-auto" aria-label="No" />
                  )}
                </TableCell>
                <TableCell>{r.transporter ?? "—"}</TableCell>
                <TableCell className="text-end">
                  {parseNum(r.transportFee) > 0 ? formatUsd(parseNum(r.transportFee), 0) : "—"}
                </TableCell>
                <TableCell>{r.agent ?? "—"}</TableCell>
                <TableCell className="text-end">
                  {parseNum(r.dutyFee) > 0 ? formatUsd(parseNum(r.dutyFee), 0) : "—"}
                </TableCell>
                <TableCell className="max-w-32 truncate text-muted-foreground">
                  {r.trackingDescription ?? "—"}
                </TableCell>
              </TableRow>
            ))}
            <GitFlatTotalsRow totals={totals} active={menu.active} count={filtered.length} />
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function GitFlatTotalsRow({
  totals,
  active,
  count,
}: {
  totals: ReturnType<typeof gitDetailTotals>;
  active: boolean;
  count: number;
}) {
  const formatUsd = useDisplayUsdFormatter();
  return (
    <TableRow className="border-t-2 font-semibold bg-muted/40">
      <TableCell className="text-center">
        {active ? "Displayed totals" : "Totals"} ({count})
      </TableCell>
      <TableCell className="text-end">{formatUsd(totals.amount, 2)}</TableCell>
      <TableCell colSpan={8} />
      <TableCell className="text-end">{formatUsd(totals.fee, 0)}</TableCell>
      <TableCell />
      <TableCell className="text-end">{formatUsd(totals.duty, 0)}</TableCell>
      <TableCell colSpan={1} />
    </TableRow>
  );
}
