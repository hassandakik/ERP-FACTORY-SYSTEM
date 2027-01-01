import type { ReactNode } from "react";
import { PhoneTableFilters } from "@/components/ui/phone-filter-row";
import { CheckCircle2, XCircle } from "lucide-react";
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
import { DataTable } from "@/components/ui/data-table";

type GitFlatField = (typeof gitFlatFields)[number];

function DelayedDays({ days }: { days: number | null | undefined }) {
  return days ? <span className="ms-1 text-destructive-soft-foreground text-[11px]">+{days}d</span> : null;
}

const columns = defineLoadedTableColumns(gitFlatFields, gitFlatLabels, gitFlatKinds, gitFlatValues, true);

export function GitDetailFlatTable({ rows, scope }: { rows: EnrichedContainerApi[]; scope: string }) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const isPhone = useErpPhoneLayout();
  const menu = useLoadedTableColumnMenus(rows, columns, scope, "git-flat");
  const filtered = menu.filteredRows;
  const totals = gitDetailTotals(filtered);

  return (
    <section aria-label={t("git-mockup.gitFlatTable")}>
      {(isPhone || menu.active) && (
        <div
          className="mb-2 flex flex-wrap items-center gap-1 print:hidden"
          aria-label={t("git-mockup.flatTableColumnControls")}
        >
          {isPhone && <PhoneTableFilters menus={menu} />}
          {menu.active && (
            <Button size="sm" variant="ghost" onClick={menu.clear}>
              {t("git-mockup.clearColumnFilters")}
            </Button>
          )}
        </div>
      )}
      <GitDetailTable
        rows={filtered}
        totals={totals}
        totalsLabel={menu.active ? t("git-mockup.displayedTotals") : t("git-mockup.totals")}
        renderHeader={(field) => menu.render(field, "desktop")}
      />
    </section>
  );
}

function DocumentsMark({ received }: { received: boolean }) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return received ? (
    <CheckCircle2 className="h-3.5 w-3.5 text-success-soft-foreground mx-auto" aria-label={t("git-mockup.yes")} />
  ) : (
    <XCircle className="h-3.5 w-3.5 text-destructive-soft-foreground mx-auto" aria-label={t("git-mockup.no")} />
  );
}

/** Every container of the report on one line, with the totals of what is displayed. */
function GitDetailTable({
  rows,
  totals,
  totalsLabel,
  renderHeader,
}: {
  rows: EnrichedContainerApi[];
  totals: ReturnType<typeof gitDetailTotals>;
  totalsLabel: string;
  renderHeader: (field: GitFlatField) => ReactNode;
}) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const formatUsd = useDisplayUsdFormatter();
  const feeOrDash = (value: string | null | undefined) => (parseNum(value) > 0 ? formatUsd(parseNum(value), 0) : "—");
  const filtered = (field: GitFlatField) => ({
    id: field,
    header: gitFlatLabels[field],
    headerMenu: renderHeader(field),
  });
  return (
    <DataTable
      rows={rows}
      rowKey={(r) => r.id}
      emptyMessage={t("git-mockup.noContainersMatchThe")}
      footerWhenEmpty
      wrapperClassName="rounded-2xl border border-border/70 bg-card/85 shadow-sm"
      className="text-xs whitespace-nowrap [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide"
      rowProps={(r) => ({
        className: cn("transition-colors hover:bg-brand/10", getRealRowBg(r)),
        "data-testid": `row-git-${r.containerNumber}`,
      })}
      columns={[
        {
          ...filtered("container"),
          className: "font-mono font-semibold",
          cell: (r) => r.containerNumber,
          footer: (
            <>
              {totalsLabel} ({rows.length})
            </>
          ),
        },
        {
          id: "amount",
          header: t("git-mockup.amount"),
          numeric: true,
          className: "font-medium",
          cell: (r) => formatUsd(parseNum(r.grandTotal), 2),
          footer: formatUsd(totals.amount, 2),
        },
        { ...filtered("company"), cell: (r) => gitFlatValues.company(r) },
        { ...filtered("eta"), cell: (r) => fmtD(gitFlatValues.eta(r)) },
        { ...filtered("truck"), className: "font-mono", cell: (r) => r.numberPlate ?? "—" },
        { ...filtered("location"), cell: (r) => r.trackingLocation ?? "—" },
        { ...filtered("border"), cell: (r) => fmtD(gitFlatValues.border(r)) },
        {
          ...filtered("maxOffload"),
          className: (r) => (r.isOverdue ? "text-destructive-soft-foreground font-bold" : undefined),
          cell: (r) => <MaxOffloadDate r={r} />,
        },
        { ...filtered("docs"), align: "center", cell: (r) => <DocumentsMark received={Boolean(r.docReceived)} /> },
        { ...filtered("transporter"), cell: (r) => r.transporter ?? "—" },
        {
          id: "fee",
          header: t("git-mockup.fee"),
          numeric: true,
          cell: (r) => feeOrDash(r.transportFee),
          footer: formatUsd(totals.fee, 0),
        },
        { ...filtered("agent"), cell: (r) => r.agent ?? "—" },
        {
          id: "duty",
          header: t("git-mockup.duty"),
          numeric: true,
          cell: (r) => feeOrDash(r.dutyFee),
          footer: formatUsd(totals.duty, 0),
        },
        {
          ...filtered("notes"),
          className: "max-w-32 truncate text-muted-foreground",
          cell: (r) => r.trackingDescription ?? "—",
        },
      ]}
    />
  );
}

function MaxOffloadDate({ r }: { r: EnrichedContainerApi }) {
  return (
    <>
      {fmtD(gitFlatValues.maxOffload(r))}
      <DelayedDays days={r.daysDelayed} />
    </>
  );
}
