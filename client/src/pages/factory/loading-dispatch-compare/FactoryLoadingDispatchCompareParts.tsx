import { codeLabel } from "@/components/CodeLabel";
import { labelSet } from "@/i18n/labelSet";
/**
 * Types, formatters and presentational pieces for the Loading Dispatch
 * comparison page (FactoryLoadingDispatchCompare). Split out so the page file
 * stays within the repository's file-size boundary; no behaviour lives here
 * that was not in the page before.
 */
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useState, type Dispatch, type SetStateAction } from "react";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useLocation } from "wouter";
import { AlertCircle, AlertTriangle, FileSearch, Package, Truck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StatusBadge as SharedStatusBadge, type StatusKind } from "@/components/StatusBadge";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ArticleStatus, BaleFinding, Comparison, FindingsKind } from "./FactoryLoadingDispatchComparePartsTypes";
import { formatNumber } from "@/lib/format/numbers";
import { StatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
export type {
  TripSummary,
  ArticleStatus,
  ArticleComparison,
  BaleFinding,
  Summary,
  Comparison,
  Filter,
  FindingsKind,
} from "./FactoryLoadingDispatchComparePartsTypes";

export const PAGE_SIZE = 80;

export function printNumber(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return formatNumber(value, { maximumFractionDigits: digits });
}
export function tripLabel(n: number): string {
  return factoryLoadingText("factory-loading.dispatch3", { n: String(String(n).padStart(3, "0")) });
}
export function dispatchBase(orderId: number): string {
  return "/factory/sales/loading/dispatch/" + orderId;
}
export function comparePath(orderId: number, dispatchId?: string): string {
  return dispatchBase(orderId) + (dispatchId ? "/" + dispatchId : "") + "/compare";
}

export async function getComparison(url: string): Promise<Comparison> {
  const response = await fetch(url, { credentials: "include", cache: "no-store" });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || factoryLoadingText("factory-loading.unableToCalculateTruck"));
  }
  return response.json() as Promise<Comparison>;
}

const ARTICLE_STATUS_KIND: Record<ArticleStatus, StatusKind> = {
  MATCH: "success",
  MISSING: "warning",
  EXTRA: "error",
  BOTH: "error",
  UNPLANNED: "neutral",
};

export function StatusBadge({ value }: { value: ArticleStatus }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const label = {
    MATCH: t("factory-loading.match"),
    MISSING: t("factory-loading.missing"),
    EXTRA: t("factory-loading.extra"),
    BOTH: t("factory-loading.difference"),
    UNPLANNED: t("factory-loading.scanned"),
  }[value];
  return <SharedStatusBadge status={ARTICLE_STATUS_KIND[value]} label={label} showIcon={false} />;
}

export function Metric({
  label,
  value,
  icon,
  unit,
  emphasis = "default",
}: {
  label: string;
  value: string;
  icon: typeof Package;
  unit?: string;
  emphasis?: "default" | "good" | "warning";
}) {
  return (
    <StatCard
      compact
      title={label}
      value={<span data-testid={"compare-" + label.toLowerCase().replace(/\s+/g, "-")}>{value}</span>}
      unit={unit}
      icon={icon}
      valueTone={emphasis === "warning" ? "warning" : emphasis === "good" ? "success" : "default"}
    />
  );
}

export function explainReason(reason: string): string {
  return (
    (
      {
        NOT_VERIFIED_ON_ANY_TRIP: factoryLoadingText("factory-loading.inMainLoadingNot"),
        EXPECTED_NOT_SCANNED: factoryLoadingText("factory-loading.assignedToThisTrip"),
        PLAN_BALE_NO_LONGER_LOADED: factoryLoadingText("factory-loading.assignedBaleWasRemoved"),
        NO_LONGER_IN_LOADING: factoryLoadingText("factory-loading.verifiedOnATruck"),
        ASSIGNED_TO_ANOTHER_TRIP: factoryLoadingText("factory-loading.verifiedHereAllocatedTo"),
        SCANNED_DIFFERENT_TRIP: factoryLoadingText("factory-loading.baleWasAssignedTo"),
        NOT_IN_TRIP_PLAN: factoryLoadingText("factory-loading.verifiedHereButNot"),
        NOT_IN_EXACT_TRIP_PLAN: factoryLoadingText("factory-loading.verifiedHereButNot2"),
        PLANNED_HERE_SCANNED_ELSEWHERE: factoryLoadingText("factory-loading.assignedToThisTrip2"),
        DUPLICATE_ACTIVE_VERIFICATION: factoryLoadingText("factory-loading.unexpectedDuplicateActiveVerif"),
      } as Record<string, string>
    )[reason] || codeLabel(reason)
  );
}

const findingColumns = defineLoadedTableColumns(
  ["reference", "article", "difference", "kg"] as const,
  labelSet(
    {
      reference: "factory-loading.baleReference2",
      article: "factory-loading.articleProduct2",
      difference: "factory-loading.difference",
      kg: "factory-loading.kg3",
    },
    factoryLoadingText
  ),
  { reference: "text", article: "text", difference: "text", kg: "number" },
  {
    reference: (row: BaleFinding) =>
      row.baleReference || factoryLoadingText("factory-loading.bale2", { baleId: String(row.baleId) }),
    article: (row: BaleFinding) => [row.articleCode, row.productName].filter(Boolean).join(" — ") || null,
    difference: (row: BaleFinding) => explainReason(row.reason),
    kg: (row: BaleFinding) => (Number.isFinite(row.weightKg) ? String(row.weightKg) : null),
  }
);

export function Findings(props: {
  title: string;
  subtitle: string;
  items: BaleFinding[];
  kind: FindingsKind;
  orderId: number;
  filterScope: string;
  canFilter: boolean;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const [, navigate] = useLocation();
  const [visibleCount, setVisibleCount] = useState(30);
  const rules = useToolbarColumnRules(
    props.canFilter ? props.items : [],
    findingColumns,
    JSON.stringify([props.filterScope, props.kind]),
    "dispatch-finding-" + props.kind,
    t("factory-loading.findingColumnFilters"),
    () => setVisibleCount(30)
  );
  const shown = props.canFilter ? rules.filteredRows : props.items;
  const visible = shown.slice(0, visibleCount);
  const icon = buildIcon(props.kind);
  const renderKind = () => (
    <div className="rounded-lg bg-muted p-4 text-sm text-muted-foreground dark:bg-[hsl(var(--factory-hue)_58%_10%)]">
      {tNode("factory-loading.noDetected", {
        value:
          props.kind === "missing"
            ? t("factory-loading.missingReferences")
            : props.kind === "unexpected"
              ? t("factory-loading.unexpectedVerifications")
              : props.kind === "cross"
                ? t("factory-loading.crossTripAllocationMismatches")
                : t("factory-loading.duplicateRecords"),
      })}
    </div>
  );
  return (
    <Card className="min-w-0 border-border dark:border-blue-500/20 dark:bg-[hsl(var(--factory-hue)_53%_13%)]">
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <span className="mt-0.5">{icon}</span>
            <div>
              <h3 className="text-sm font-bold">{props.title}</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">{props.subtitle}</p>
            </div>
          </div>
          <Badge variant="secondary">{printNumber(props.items.length)}</Badge>
        </div>
        {props.items.length === 0 ? (
          renderKind()
        ) : (
          <>
            {props.canFilter && rules.controls}
            {props.canFilter && rules.noMatches && (
              <p className="text-sm text-muted-foreground">{t("factory-loading.noReferencesMatchThe")}</p>
            )}
            <div className="max-h-[420px] overflow-x-auto overflow-y-auto max-sm:max-h-none max-sm:overflow-visible rounded-lg border dark:border-slate-700">
              <MobileCardsTable className="w-full min-w-[480px] text-start text-xs">
                <BaleReference2Section />
                <tbody>
                  {visible.map((finding, i) => (
                    <tr
                      key={finding.baleId + ":" + finding.reason + ":" + i}
                      className="border-t dark:border-slate-700"
                    >
                      <td className="px-3 py-2 align-top">
                        <p className="font-mono font-semibold">
                          {finding.baleReference || t("factory-loading.bale2", { baleId: String(finding.baleId) })}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {finding.articleCode || t("factory-loading.noArticle")} ·{" "}
                          {finding.productName || t("factory-loading.bale")}
                        </p>
                      </td>
                      <td className="px-3 py-2 align-top">
                        <p>{explainReason(finding.reason)}</p>
                        {finding.expectedDispatchNumber && (
                          <p className="text-[11px] text-blue-600 dark:text-sky-300">
                            {tNode("factory-loading.expectedOn", {
                              tripLabel: tripLabel(finding.expectedDispatchNumber),
                            })}
                          </p>
                        )}
                        {finding.dispatchNumber && (
                          <button
                            type="button"
                            className="mt-1 text-[11px] text-blue-600 underline-offset-2 hover:underline dark:text-sky-300"
                            onClick={() => navigate(dispatchBase(props.orderId) + "/" + finding.dispatchId)}
                          >
                            {tNode("factory-loading.scannedOn", {
                              tripLabel: tripLabel(finding.dispatchNumber),
                              value: finding.scannedBy
                                ? ` ${t("factory-loading.by", { scannedBy: String(finding.scannedBy) })}`
                                : "",
                            })}
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2 text-end align-top font-mono">{printNumber(finding.weightKg, 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </MobileCardsTable>
            </div>
            <ShowNextReferencesSection shown={shown} visibleCount={visibleCount} setVisibleCount={setVisibleCount} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function BaleReference2Section() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <thead className="sticky top-0 bg-muted text-muted-foreground dark:bg-[hsl(var(--factory-hue)_58%_10%)]">
      <tr>
        <th className="px-3 py-2">{t("factory-loading.baleReference2")}</th>
        <th className="px-3 py-2">{t("factory-loading.difference")}</th>
        <th className="px-3 py-2 text-end">{t("factory-loading.kg3")}</th>
      </tr>
    </thead>
  );
}

function buildIcon(kind: FindingsKind) {
  return kind === "missing" ? (
    <FileSearch className="h-4 w-4 text-warning-soft-foreground" />
  ) : kind === "unexpected" ? (
    <AlertCircle className="h-4 w-4 text-destructive-soft-foreground" />
  ) : kind === "cross" ? (
    <Truck className="h-4 w-4 text-blue-500" />
  ) : (
    <AlertTriangle className="h-4 w-4 text-destructive-soft-foreground" />
  );
}

function ShowNextReferencesSection({
  shown,
  visibleCount,
  setVisibleCount,
}: {
  shown: BaleFinding[];
  visibleCount: number;
  setVisibleCount: Dispatch<SetStateAction<number>>;
}) {
  const { tNode, t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {shown.length > visibleCount && (
        <Button size="sm" variant="outline" onClick={() => setVisibleCount((count) => count + 100)}>
          {tNode("factory-loading.showNextReferences", {
            printNumber: printNumber(Math.min(100, shown.length - visibleCount)),
          })}
        </Button>
      )}
      {visibleCount > 30 && (
        <Button size="sm" variant="ghost" onClick={() => setVisibleCount(30)}>
          {t("factory-loading.showFewer")}
        </Button>
      )}
    </div>
  );
}
