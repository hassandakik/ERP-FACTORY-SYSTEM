import { PhoneFilterMenus } from "@/components/ui/phone-filter-row";
import type { JSX } from "react";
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
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

type GitFlatField = (typeof gitFlatFields)[number];

function DelayedDays({ days }: { days: number | null | undefined }) {
  return days ? <span className="ms-1 text-destructive-soft-foreground text-[11px]">+{days}d</span> : null;
}

const columns = defineLoadedTableColumns(gitFlatFields, gitFlatLabels, gitFlatKinds, gitFlatValues, true);

/** Column headings with their filters. */
function GitDetailHeadings({ head }: { head: (field: GitFlatField) => string | JSX.Element }) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <TableHeader>
      <TableRow className="bg-muted/70">
        <TableHead>{head("container")}</TableHead>
        <TableHead className="text-end">{t("git-mockup.amount")}</TableHead>
        <TableHead>{head("company")}</TableHead>
        <TableHead>{head("eta")}</TableHead>
        <TableHead>{head("truck")}</TableHead>
        <TableHead>{head("location")}</TableHead>
        <TableHead>{head("border")}</TableHead>
        <TableHead>{head("maxOffload")}</TableHead>
        <TableHead className="text-center">{head("docs")}</TableHead>
        <TableHead>{head("transporter")}</TableHead>
        <TableHead className="text-end">{t("git-mockup.fee")}</TableHead>
        <TableHead>{head("agent")}</TableHead>
        <TableHead className="text-end">{t("git-mockup.duty")}</TableHead>
        <TableHead>{head("notes")}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

export function GitDetailFlatTable({ rows, scope }: { rows: EnrichedContainerApi[]; scope: string }) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const formatUsd = useDisplayUsdFormatter();
  const isPhone = useErpPhoneLayout();
  const menu = useLoadedTableColumnMenus(rows, columns, scope, "git-flat");
  const filtered = menu.filteredRows;
  const totals = gitDetailTotals(filtered);
  const head = (field: GitFlatField) => (isPhone ? gitFlatLabels[field] : menu.render(field, "desktop"));

  return (
    <section aria-label={t("git-mockup.gitFlatTable")}>
      {(isPhone || menu.active) && (
        <div
          className="mb-2 flex flex-wrap items-center gap-1 print:hidden"
          aria-label={t("git-mockup.flatTableColumnControls")}
        >
          {isPhone && (
            <PhoneFilterMenus>
              {gitFlatFields.map((field) => (
                <span key={field}>{menu.render(field, "mobile")}</span>
              ))}
            </PhoneFilterMenus>
          )}
          {menu.active && (
            <Button size="sm" variant="ghost" onClick={menu.clear}>
              {t("git-mockup.clearColumnFilters")}
            </Button>
          )}
        </div>
      )}
      <div className="overflow-x-auto rounded-2xl border border-border/70 bg-card/85 shadow-sm">
        <Table
          className="text-xs whitespace-nowrap [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide"
          mobileLayout="cards"
        >
          <GitDetailHeadings head={head} />
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={14} className="py-8 text-center">
                  {t("git-mockup.noContainersMatchThe")}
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
                  <DelayedDays days={r.daysDelayed} />
                </TableCell>
                <TableCell className="text-center">
                  {r.docReceived ? (
                    <CheckCircle2
                      className="h-3.5 w-3.5 text-success-soft-foreground mx-auto"
                      aria-label={t("git-mockup.yes")}
                    />
                  ) : (
                    <XCircle
                      className="h-3.5 w-3.5 text-destructive-soft-foreground mx-auto"
                      aria-label={t("git-mockup.no")}
                    />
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
  const { t } = useModuleTranslation(gitMockupCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <TableRow className="border-t-2 font-semibold bg-muted/40">
      <TableCell className="text-center">
        {active ? t("git-mockup.displayedTotals") : t("git-mockup.totals")} ({count})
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
