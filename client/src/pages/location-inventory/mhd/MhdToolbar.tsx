import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { MhdDraftEditor } from "./MhdDraftEditor";
import { draftScope } from "./mhdDraftStorage";
import { MhdSales } from "./MhdSales";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { MhdMatches } from "@shared/mhdInventory";
import type { Company } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getAppDate } from "@/lib/queryClient";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { MhdCoverage, type MhdRow } from "./MhdCoverage";
import { MhdCompanies } from "./MhdCompanies";
import { mhdQuery } from "./mhdFilters";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

type Props = {
  userId?: string | number;
  active: Company | null;
  children?: React.ReactNode;
  companies: Company[];
  rows: MhdRow[];
};

function eligible(c: Company) {
  return c.active && c.companyType === "erp" && !hasRolePermission(c.role, "pos.terminal");
}

export function MhdToolbar(props: Props) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const [enabled, setEnabled] = useState(false);
  const { active, rows, children } = props;
  const {
    allowed,
    setSelection,
    options,
    selected,
    ids,
    period,
    setPeriod,
    from,
    setFrom,
    to,
    setTo,
    url,
    query,
    today,
  } = useMhdMatches(props, enabled);

  if (!allowed || !active) return <>{children}</>;
  const scope = getDraftScope(enabled, props.userId, active);
  const params = new URLSearchParams(url?.split("?")[1]);
  const start = params.get("startDate");
  const end = params.get("endDate") ?? today;
  const view = enabled
    ? {
        companies: selected,
        data: !query.isError && url && query.data?.sourceCompanyId === active.id ? query.data : undefined,
        start,
        end,
        label: start ? start + " – " + end : t("location-inventory.allTime"),
      }
    : null;
  const renderCoverage = () => {
    if (!ids.length) return t("location-inventory.selectCompanies");
    if (!url) return t("location-inventory.enterAValidDate");
    if (!rows.length) return t("location-inventory.openInventoryToCheck");
    if (query.isError)
      return (
        <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
          {t("location-inventory.comparisonUnavailableRetry")}
        </Button>
      );
    if (query.data?.sourceCompanyId !== active.id) return t("location-inventory.checkingItemCodes");
    return <MhdCoverage data={query.data} companies={selected} rows={rows} />;
  };
  return (
    <MhdSales.Provider value={view}>
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-1.5 text-xs">
        <Button
          size="sm"
          aria-pressed={enabled}
          variant={enabled ? "default" : "outline"}
          onClick={() => setEnabled(!enabled)}
        >
          {t("location-inventory.mhdView")}
        </Button>
        {enabled && (
          <>
            <MhdCompanies companies={options} ids={ids} onChange={setSelection} />
            <label className="flex items-center gap-2">
              {t("location-inventory.salesPeriod")}
              <select
                className="h-8 rounded-md border bg-background px-2"
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
              >
                {[7, 30, 60, 90].map((n) => (
                  <option key={n} value={n}>
                    {t("location-inventory.lastDays", { n })}
                  </option>
                ))}
                <option value="all">{t("location-inventory.allTime")}</option>
                <option value="custom">{t("location-inventory.custom")}</option>
              </select>
            </label>
            {period === "custom" && (
              <>
                <MhdCustomPeriod active={active} from={from} ids={ids} setFrom={setFrom} setTo={setTo} to={to} />
              </>
            )}
            <div aria-live="polite" className="min-w-0 text-muted-foreground">
              {renderCoverage()}
            </div>
          </>
        )}
      </div>
      {scope ? (
        <MhdDraftEditor key={scope} scope={scope}>
          {children}
        </MhdDraftEditor>
      ) : (
        children
      )}
    </MhdSales.Provider>
  );
}

function useMhdMatches(props: Props, enabled: boolean) {
  const { active, companies, rows } = props;
  const allowed = active && eligible(active);
  const [selection, setSelection] = useState(active ? [active.id] : []);
  const options = useMemo(() => companies.filter(eligible), [companies]);
  const selected = useMemo(() => options.filter((c) => selection.includes(c.id)), [options, selection]);
  const ids = selected.map((c) => c.id);
  const today = getAppDate();
  const [period, setPeriod] = useState("30");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const url = mhdQuery(ids, period, from, to, today);
  const query = useQuery<MhdMatches>({
    queryKey: erpCompanyDataKey(url ?? "mhd-disabled", active?.id, ids, props.userId, active?.role),
    enabled: !!allowed && enabled && !!url && (rows.length > 0 || !!props.userId),
    staleTime: 60000,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: 60000,
  });

  return {
    allowed,
    setSelection,
    options,
    selected,
    ids,
    period,
    setPeriod,
    from,
    setFrom,
    to,
    setTo,
    url,
    query,
    today,
  };
}

function getDraftScope(enabled: boolean, userId: Props["userId"], active: Company) {
  return enabled && userId != null && active.role && !hasRolePermission(active.role, "restricted.view_only")
    ? draftScope(String(userId), active.id)
    : null;
}

function MhdCustomPeriod({
  active,
  from,
  ids,
  setFrom,
  setTo,
  to,
}: {
  active: Company;
  from: string;
  ids: number[];
  setFrom: (date: string) => void;
  setTo: (date: string) => void;
  to: string;
}) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  return (
    <BrowseRangeNavigation
      from={from}
      to={to}
      onChange={(from, to) => {
        setFrom(from);
        setTo(to);
      }}
      scopeKey={JSON.stringify(["mhd-sales", active.id, ids])}
      primary={false}
      navigationLabel={t("location-inventory.mhdSalesPeriod")}
    >
      <div className="flex min-w-0 flex-wrap items-end gap-2">
        <Input
          className="h-8 w-36"
          type="date"
          aria-label={t("location-inventory.salesFrom")}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input
          className="h-8 w-36"
          type="date"
          aria-label={t("location-inventory.salesThrough")}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </div>
    </BrowseRangeNavigation>
  );
}
