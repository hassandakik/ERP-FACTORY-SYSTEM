import { Fragment } from "react";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { Building2, Layers3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { parseNum, groupBySupplier } from "./helpers";
import type { EnrichedContainerApi } from "./types";
import { useMobileCardTable } from "@/components/ui/mobile-card-table";
import { WorkbookDataRow } from "./WorkbookDataRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog, gitMockupText } from "@/i18n/catalog/git-mockup";

export function WorkbookLegend() {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-card/70 px-3 py-2 text-[11px] text-muted-foreground shadow-sm">
      <span className="me-1 font-semibold text-foreground/80">{t("git-mockup.rowStatus")}</span>
      <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-warning bg-yellow-300" />{" "}
        {t("git-mockup.upcomingEtaDocsPending")}
      </span>
      <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-destructive bg-rose-400" />{" "}
        {t("git-mockup.atPortDocsMissing")}
      </span>
      <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-warning bg-amber-300" />{" "}
        {t("git-mockup.docsReadyNotSent")}
      </span>
      <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-destructive bg-red-400" />{" "}
        {t("git-mockup.offloadOverdue")}
      </span>
      <span className="flex items-center gap-1.5 rounded-full bg-muted/60 px-2 py-1">
        <span className="inline-block h-2.5 w-2.5 rounded-full border border-warning bg-orange-400" />{" "}
        {t("git-mockup.delayed")}
      </span>
    </div>
  );
}

// Shared widths keep columns aligned across every company and destination table.
const WORKBOOK_COLUMN_WIDTHS = [120, 72, 106, 76, 90, 144, 86, 106, 96, 110, 90, 70, 90, 124];
const WORKBOOK_COLS = WORKBOOK_COLUMN_WIDTHS.length;
const WORKBOOK_TOTAL_WIDTH = WORKBOOK_COLUMN_WIDTHS.reduce((sum, width) => sum + width, 0);

/** Workbook grid; on ERP phones each container row reads as a card. */
function WorkbookTable({ children }: { children: React.ReactNode }) {
  const { cards, tableProps } = useMobileCardTable();
  return (
    <table
      {...tableProps}
      className={cn(
        "w-full border-collapse whitespace-nowrap text-xs [&_th]:sticky [&_th]:top-0 [&_th]:z-10",
        !cards && "min-w-[1280px] table-fixed [&_td]:text-center [&_td]:align-middle [&_th]:align-middle"
      )}
    >
      {!cards && (
        <colgroup>
          {WORKBOOK_COLUMN_WIDTHS.map((width, index) => (
            <col key={index} style={{ width: `${(width / WORKBOOK_TOTAL_WIDTH) * 100}%` }} />
          ))}
        </colgroup>
      )}
      {children}
    </table>
  );
}

function SupplierGroupedRows({ rows }: { rows: EnrichedContainerApi[] }) {
  const groups = groupBySupplier(rows);
  if (groups.length <= 1)
    return (
      <>
        {rows.map((r) => (
          <WorkbookDataRow key={r.id} r={r} />
        ))}
      </>
    );
  return (
    <>
      {groups.map(({ name, rows: sRows }) => (
        <Fragment key={`sup-${name}`}>
          <tr className="border-t border-violet-200/50 bg-violet-50/70 dark:border-violet-500/20 dark:bg-violet-400/10">
            <td
              colSpan={WORKBOOK_COLS}
              className="px-3 py-2 text-center text-[10px] font-bold uppercase tracking-widest text-violet-800 dark:text-violet-200"
            >
              {name} — {sRows.length}
            </td>
          </tr>
          {sRows.map((r) => (
            <WorkbookDataRow key={r.id} r={r} />
          ))}
        </Fragment>
      ))}
    </>
  );
}

/** Column headings of the workbook. */
function WorkbookHeadings() {
  const { t } = useModuleTranslation(gitMockupCatalog);
  return (
    <tr className="border-b border-border/70 bg-muted/75 text-muted-foreground">
      <th className="py-1 px-2 font-semibold text-center">{t("git-mockup.ctr")}</th>
      <th className="py-1 px-2 font-semibold text-center">{t("git-mockup.supplier2")}</th>
      <th className="py-1 px-2 font-semibold text-center">AMOUNT</th>
      <th className="py-1 px-2 font-semibold text-center">ETA</th>
      <th className="py-1 px-2 font-semibold text-center">{t("git-mockup.truck")}</th>
      <th className="py-1 px-2 font-semibold text-center">{t("git-mockup.location")}</th>
      <th className="py-1 px-2 font-semibold text-center">{t("git-mockup.borderDt")}</th>
      <th className="py-1 px-2 font-semibold text-center">{t("git-mockup.maxOffload")}</th>
      <th className="py-1 px-2 font-semibold text-center">{t("git-mockup.docsRcvd")}</th>
      <th className="py-1 px-2 font-semibold text-center">{t("git-mockup.transporter2")}</th>
      <th className="py-1 px-2 font-semibold text-center">FEE</th>
      <th className="py-1 px-2 font-semibold text-center">AGENT</th>
      <th className="py-1 px-2 font-semibold text-center">DUTY</th>
      <th className="py-1 px-2 font-semibold text-center">NOTES</th>
    </tr>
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
  const { t, tNode } = useModuleTranslation(gitMockupCatalog);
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

  const columnHeaders = <WorkbookHeadings />;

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
                <div className="grid grid-cols-1 items-center justify-items-center gap-2 border-b border-violet-200/75 bg-violet-50 px-4 py-2.5 text-center dark:border-violet-500/25 dark:bg-violet-500/15 lg:grid-cols-3">
                  <span className="flex min-w-0 items-center justify-center gap-2 text-xs font-bold uppercase tracking-wide text-violet-900 dark:text-violet-200 lg:col-start-2">
                    <Layers3 className="h-3.5 w-3.5" aria-hidden="true" />
                    {name}
                  </span>
                  <span className="rounded-full border border-violet-200/70 bg-background/60 px-2.5 py-1 text-xs font-semibold tabular-nums text-violet-800 dark:border-violet-400/20 dark:text-violet-200 lg:col-start-3 lg:justify-self-end">
                    {tNode("git-mockup.containers4", { count: shopRows.length, amount: formatUsd(st.amount, 2) })}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <WorkbookTable>
                    <thead>{columnHeaders}</thead>
                    <tbody>
                      <SupplierGroupedRows rows={shopRows} />
                      <WorkbookShopTotals count={shopRows.length} totals={st} />
                    </tbody>
                  </WorkbookTable>
                </div>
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
        <div className="overflow-x-auto">
          <WorkbookTable>
            <thead>{columnHeaders}</thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={WORKBOOK_COLS} className="py-3 text-center text-muted-foreground italic text-xs">
                    {t("git-mockup.noContainers")}
                  </td>
                </tr>
              ) : (
                <SupplierGroupedRows rows={rows} />
              )}
              {rows.length > 0 && (
                <tr className={cn("border-t-2 text-xs font-bold", headerBg, headerText)}>
                  <td colSpan={2} className="py-1 px-2">
                    {tNode("git-mockup.totalCtr", { count: rows.length })}
                  </td>
                  <td className="py-1 px-2">{formatUsd(total.amount, 2)}</td>
                  <td colSpan={7} />
                  <td className="py-1 px-2">{total.fee > 0 ? formatUsd(total.fee, 0) : "—"}</td>
                  <td />
                  <td className="py-1 px-2">{total.duty > 0 ? formatUsd(total.duty, 0) : "—"}</td>
                  <td colSpan={1} />
                </tr>
              )}
            </tbody>
          </WorkbookTable>
        </div>
      )}
    </div>
  );
}

function WorkbookShopTotals({
  count,
  totals: st,
}: {
  count: number;
  totals: { amount: number; fee: number; duty: number };
}) {
  const { tNode } = useModuleTranslation(gitMockupCatalog);
  const formatUsd = useDisplayUsdFormatter();
  return (
    <tr className="border-t border-violet-200 bg-violet-50/70 text-xs font-semibold text-violet-900 dark:border-violet-500/25 dark:bg-violet-500/10 dark:text-violet-200">
      <td colSpan={2} className="py-1 px-2">
        {tNode("git-mockup.subTotalCtr", { count })}
      </td>
      <td className="py-1 px-2">{formatUsd(st.amount, 2)}</td>
      <td colSpan={7} />
      <td className="py-1 px-2">{st.fee > 0 ? formatUsd(st.fee, 0) : "—"}</td>
      <td />
      <td className="py-1 px-2">{st.duty > 0 ? formatUsd(st.duty, 0) : "—"}</td>
      <td colSpan={1} />
    </tr>
  );
}
