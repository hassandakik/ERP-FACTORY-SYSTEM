import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { Building2, Layers3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { parseNum } from "./helpers";
import type { EnrichedContainerApi } from "./types";
import { WorkbookTable } from "./WorkbookTable";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog, gitMockupText } from "@/i18n/catalog/git-mockup";

export function WorkbookLegend() {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-card/70 px-3 py-2 text-[11px] text-muted-foreground shadow-sm">
      <span className="me-1 font-semibold text-foreground/80">{t("git-mockup.rowStatus")}</span>
      <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-warning bg-warning" />{" "}
        {t("git-mockup.upcomingEtaDocsPending")}
      </span>
      <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-destructive bg-destructive" />{" "}
        {t("git-mockup.atPortDocsMissing")}
      </span>
      <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-warning bg-warning" />{" "}
        {t("git-mockup.docsReadyNotSent")}
      </span>
      <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-destructive bg-destructive" />{" "}
        {t("git-mockup.offloadOverdue")}
      </span>
      <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-warning bg-warning" />{" "}
        {t("git-mockup.delayed")}
      </span>
    </div>
  );
}

export function RealWorkbookBlock({
  companyName,
  rows,
  headerBg,
  headerText,
}: {
  companyName: string;
  rows: EnrichedContainerApi[];
  headerBg: string;
  headerText: string;
}) {
  const { tNode } = useModuleTranslation(gitMockupCatalog);
  const formatUsd = useDisplayUsdFormatter();
  const total = {
    amount: rows.reduce((s, r) => s + parseNum(r.grandTotal), 0),
    fee: rows.reduce((s, r) => s + parseNum(r.transportFee), 0),
    duty: rows.reduce((s, r) => s + parseNum(r.dutyFee), 0),
  };

  const shopGroups: Array<{ name: string; rows: EnrichedContainerApi[] }> = [];
  for (const r of rows) {
    const key = r.shopName?.trim() || gitMockupText("git-mockup.unassignedLocation");
    const existing = shopGroups.find((g) => g.name === key);
    if (existing) existing.rows.push(r);
    else shopGroups.push({ name: key, rows: [r] });
  }
  shopGroups.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  const hasShops = shopGroups.length > 0;

  return (
    <div className="overflow-hidden rounded-2xl border border-border/70 bg-card/90 shadow-sm dark:shadow-black/20">
      <div
        className={cn(
          "grid grid-cols-1 items-center justify-items-center gap-2 px-4 py-3 text-center shadow-sm lg:grid-cols-3",
          headerBg,
          headerText
        )}
      >
        <div className="flex min-w-0 items-center justify-center gap-2 lg:col-start-2">
          <Building2 className="h-4 w-4 opacity-80" aria-hidden="true" />
          <span className="text-sm font-bold tracking-wide">{companyName}</span>
        </div>
        <span className="rounded-full bg-black/10 px-3 py-1 text-xs font-bold tabular-nums dark:bg-white/10 lg:col-start-3 lg:justify-self-end">
          {tNode("git-mockup.otwContainers", { count: rows.length, amount: formatUsd(total.amount, 2) })}
        </span>
      </div>

      {hasShops ? (
        <div className="divide-y divide-border/60">
          {shopGroups.map(({ name, rows: shopRows }) => {
            const st = {
              amount: shopRows.reduce((s, r) => s + parseNum(r.grandTotal), 0),
              fee: shopRows.reduce((s, r) => s + parseNum(r.transportFee), 0),
              duty: shopRows.reduce((s, r) => s + parseNum(r.dutyFee), 0),
            };
            return (
              <div key={name}>
                <div className="grid grid-cols-1 items-center justify-items-center gap-2 border-b border-brand-soft-border bg-brand-soft px-4 py-2.5 text-center lg:grid-cols-3">
                  <span className="flex min-w-0 items-center justify-center gap-2 text-xs font-bold uppercase tracking-wide text-brand-soft-foreground lg:col-start-2">
                    <Layers3 className="h-3.5 w-3.5" aria-hidden="true" />
                    {name}
                  </span>
                  <span className="rounded-full border border-brand-soft-border bg-background/60 px-2.5 py-1 text-xs font-semibold tabular-nums text-brand-soft-foreground lg:col-start-3 lg:justify-self-end">
                    {tNode("git-mockup.containers4", { count: shopRows.length, amount: formatUsd(st.amount, 2) })}
                  </span>
                </div>
                <WorkbookTable
                  rows={shopRows}
                  totals={st}
                  totalLabel={tNode("git-mockup.subTotalCtr", { count: shopRows.length })}
                  totalClassName="border-t border-brand-soft-border bg-brand-soft/70 text-xs font-semibold text-brand-soft-foreground"
                />
              </div>
            );
          })}
          <div
            className={cn(
              "flex flex-wrap items-center justify-center gap-x-6 gap-y-2 px-4 py-2.5 text-center text-xs font-bold",
              headerBg,
              headerText
            )}
          >
            <span>{tNode("git-mockup.totalCtr", { count: rows.length })}</span>
            <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
              <span>{formatUsd(total.amount, 2)}</span>
              {total.fee > 0 && <span>{tNode("git-mockup.transport2", { fee: formatUsd(total.fee, 0) })}</span>}
              {total.duty > 0 && <span>{tNode("git-mockup.duty4", { duty: formatUsd(total.duty, 0) })}</span>}
            </div>
          </div>
        </div>
      ) : (
        <WorkbookTable
          rows={rows}
          totals={total}
          totalLabel={tNode("git-mockup.totalCtr", { count: rows.length })}
          totalClassName={cn("border-t-2 text-xs font-bold", headerBg, headerText)}
        />
      )}
    </div>
  );
}
