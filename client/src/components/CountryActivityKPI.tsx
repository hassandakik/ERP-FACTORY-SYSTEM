import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ChevronLeft, Container, ShoppingCart, Globe, Loader2 } from "lucide-react";
import { SURFACE_CLASS } from "@/components/pageLook";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { apiRequest } from "@/lib/queryClient";
import { EmptyState } from "@/components/ui/page-state";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { translateApplicationText } from "@/i18n/applicationTranslations";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import {
  addDays,
  formatRange,
  toDateStr,
  type ActivityResponse,
  type CompanyActivity,
} from "./CountryActivityKPIContainerChargesDialog";
import { WINDOW_DAYS, CompanyDayGrid } from "./CountryActivityKPIParts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";

// ── Single company row ────────────────────────────────────────────────────────
function CompanyRow({ company }: { company: CompanyActivity }) {
  const [expanded, setExpanded] = useState(false);
  const hasActivity = company.totalOffloads > 0 || company.totalPurchases > 0;

  return (
    <div className="border-b last:border-0">
      <button
        className={cn(
          "w-full flex items-center gap-3 py-2.5 px-3 text-sm text-start transition-colors",
          "hover-elevate rounded-md",
          !hasActivity && "opacity-60"
        )}
        onClick={() => setExpanded((v) => !v)}
        data-testid={`button-country-expand-${company.id}`}
      >
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight data-directional-icon="true" className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        )}

        <span className="font-medium flex-1 truncate">{company.name}</span>

        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="secondary" className="gap-1 text-xs font-mono" data-testid={`badge-offloads-${company.id}`}>
            <Container className="h-2.5 w-2.5" />
            {company.totalOffloads}
          </Badge>
          <Badge variant="secondary" className="gap-1 text-xs font-mono" data-testid={`badge-purchases-${company.id}`}>
            <ShoppingCart className="h-2.5 w-2.5" />
            {company.totalPurchases}
          </Badge>
        </div>
      </button>

      {expanded && (
        <div className="ps-8 pe-3 pb-3">
          <CompanyDayGrid days={company.days} />
        </div>
      )}
    </div>
  );
}

// ── Data hook ─────────────────────────────────────────────────────────────────
// A payload without a companies array is reported as unavailable rather than
// rendered as an empty list, so a broken response is never mistaken for "no data".
// The companies it may show depend on the active company's role, so the cache is keyed by it:
// a switch must never show the previous company's activity.
function useCountryActivity(startStr: string, endStr: string) {
  const { selectedCompany } = useCompany();
  const { data, isLoading, isError } = useQuery<ActivityResponse>({
    queryKey: companyQueryKey(
      "/api/stats/country-activity",
      selectedCompany?.id,
      selectedCompany?.role,
      startStr,
      endStr
    ),
    enabled: Boolean(selectedCompany?.id),
    placeholderData: () => undefined,
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/stats/country-activity?startDate=${startStr}&endDate=${endStr}`);
      return (await res.json()) as ActivityResponse;
    },
    staleTime: 60_000,
    retry: 1,
  });

  const companies = Array.isArray(data?.companies) ? data.companies : null;
  const activityUnavailable = isError || (data != null && companies === null);
  const summary = useMemo(() => {
    if (!companies) return { totalOffloads: 0, totalPurchases: 0 };
    return companies.reduce(
      (acc, c) => ({
        totalOffloads: acc.totalOffloads + c.totalOffloads,
        totalPurchases: acc.totalPurchases + c.totalPurchases,
      }),
      { totalOffloads: 0, totalPurchases: 0 }
    );
  }, [companies]);

  return { isLoading, companies, activityUnavailable, summary };
}

// ── Expanded body ─────────────────────────────────────────────────────────────
function ActivityBody({
  isLoading,
  activityUnavailable,
  companies,
}: {
  isLoading: boolean;
  activityUnavailable: boolean;
  companies: CompanyActivity[] | null;
}) {
  const { t } = useModuleTranslation(dashboardCatalog);
  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (activityUnavailable) {
    return <p className="text-sm text-destructive text-center py-8">{t("dashboard.failedLoadActivity")}</p>;
  }
  if (!companies || companies.length === 0) {
    return <EmptyState title={t("dashboard.noErpCompaniesFound")} className="m-3 py-8" />;
  }
  return (
    <div className="px-2 py-1">
      {companies.map((c) => (
        <CompanyRow key={c.id} company={c} />
      ))}
    </div>
  );
}

// ── Main exported component ───────────────────────────────────────────────────
export function CountryActivityKPI() {
  const { t, tNode } = useModuleTranslation(dashboardCatalog);
  const language = useApplicationLanguageCode();
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  // offset is in days (1 = move back 1 day), not weeks
  const [offset, setOffset] = useState(0);
  const [expanded, setExpanded] = useState(false);

  const endDate = useMemo(() => addDays(today, -offset), [today, offset]);
  const startDate = useMemo(() => addDays(endDate, -(WINDOW_DAYS - 1)), [endDate]);
  const endStr = toDateStr(endDate);
  const startStr = toDateStr(startDate);

  const canGoForward = offset > 0;

  const { isLoading, companies, activityUnavailable, summary } = useCountryActivity(startStr, endStr);

  return (
    <Card className={cn("border-0", SURFACE_CLASS)}>
      {/* Header row — always visible. The expand toggle and the day navigator are siblings,
          so no button sits inside another interactive control. */}
      <div className="w-full flex flex-wrap items-center gap-3 p-4">
        <button
          type="button"
          aria-expanded={expanded}
          className="flex flex-1 min-w-0 items-center gap-2 rounded-md text-start max-sm:basis-full hover-elevate focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setExpanded((v) => !v)}
          data-testid="button-country-activity-expand"
        >
          <span className="h-7 w-7 rounded-md bg-primary/10 flex items-center justify-center shrink-0">
            <Globe className="h-4 w-4 text-primary" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold leading-none">{t("dashboard.activityCompany")}</span>
            <span className="block text-xs text-muted-foreground mt-0.5">{t("dashboard.offloadedContainers")}</span>
          </span>

          {expanded ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight data-directional-icon="true" className="h-4 w-4 text-muted-foreground shrink-0" />
          )}
        </button>

        {/* KPI badges */}
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : activityUnavailable ? (
          <span className="text-sm text-muted-foreground">
            {translateApplicationText("dashboard.activityUnavailable", language)}
          </span>
        ) : (
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1 text-xs" data-testid="badge-total-offloads">
              <Container className="h-3 w-3" />
              {tNode("dashboard.offloaded", { totalOffloads: summary.totalOffloads })}
            </Badge>
            <Badge variant="secondary" className="gap-1 text-xs" data-testid="badge-total-purchases">
              <ShoppingCart className="h-3 w-3" />
              {tNode("dashboard.imported", { totalPurchases: summary.totalPurchases })}
            </Badge>
          </div>
        )}

        {/* Date navigator — moves 1 day at a time */}
        <div className="flex items-center gap-1 shrink-0">
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            onClick={() => setOffset((o) => o + 1)}
            data-testid="button-activity-prev"
            title={t("dashboard.previousDay")}
          >
            <ChevronLeft data-directional-icon="true" className="h-4 w-4" />
          </Button>

          <span className="text-xs text-muted-foreground whitespace-nowrap min-w-[120px] text-center select-none">
            {formatRange(startStr, endStr)}
          </span>

          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            onClick={() => setOffset((o) => Math.max(0, o - 1))}
            disabled={!canGoForward}
            data-testid="button-activity-next"
            title={t("dashboard.nextDay")}
          >
            <ChevronRight data-directional-icon="true" className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Expandable body */}
      {expanded && (
        <div className="border-t">
          <ActivityBody isLoading={isLoading} activityUnavailable={activityUnavailable} companies={companies} />
        </div>
      )}
    </Card>
  );
}
