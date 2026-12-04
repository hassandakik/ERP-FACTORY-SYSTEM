import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { ChartNoAxesCombined, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { useCompany } from "@/contexts/CompanyContext";
import { useCan } from "@/hooks/useCan";
import {
  assertCompanyReadSnapshot,
  captureCompanyReadSnapshot,
} from "@/lib/companyCacheScope";
import { SackReportExcelButton } from "./SackReportExcelButton";
import type { SackProfitReport } from "@shared/retailSackProfitability";
import { useSackProfitabilityAccess } from "./RetailSackProfitabilityLink";
import { getJson, type Location } from "./retailInventoryTypes";
import {
  profitHref,
  profitQuery,
  readProfitFilters,
  type ProfitFilters,
} from "./retailSackProfitabilityFilters";
import { RetailSackProfitFilters } from "./RetailSackProfitFilters";
import {
  ProfitSummary,
  SackComparison,
  GroupComparison,
  ItemProfit,
  reportNumber,
  ReportPagination,
} from "./RetailSackProfitTables";

const endpoint = "/api/retail/sack-profitability";
const groups = ["Sacks", "Suppliers", "Bale types"] as const;
const pageSize = 40;
type Group = (typeof groups)[number];
const positiveId = (s: string) =>
  /^[1-9]\d*$/.test(s) && Number(s) <= 2147483647;

export default function RetailSackProfitability({
  basePath,
}: {
  basePath: string;
}) {
  const { selectedCompany } = useCompany();
  const access = useSackProfitabilityAccess();
  const exportAccess = useCan("retail.stock_items", "export", {
    featureKey: "exp_excel",
    legacyAllowed: access.allowed,
  });
  const search = useSearch();
  const [, navigate] = useLocation();
  const params = new URLSearchParams(search);
  const suppliedCompany = params.get("reportCompany");
  const current =
    !!selectedCompany &&
    (!suppliedCompany || suppliedCompany === String(selectedCompany.id));
  const detail = params.get("sackId");
  const comparison = params.get("sackIds");
  const ids = comparison?.split(",") ?? [];
  const invalidIds =
    (detail !== null && !positiveId(detail)) ||
    ids.length > 200 ||
    ids.some((id) => !positiveId(id));
  if (!current || !access.allowed || invalidIds) {
    const message = !current
      ? "Open this report from its Retail company."
      : invalidIds
        ? "This sack selection is invalid."
        : access.pending
          ? "Checking report access…"
          : "You need Retail analytics, cost and profit permissions to view sack profitability.";
    return (
      <section className="space-y-3 p-6">
        <h1 className="text-xl font-semibold">Sack profitability</h1>
        <p role="status">{message}</p>
        <Button variant="outline" onClick={() => navigate(basePath)}>
          Back
        </Button>
      </section>
    );
  }
  return (
    <Report
      key={`${selectedCompany.id}:${selectedCompany.assignedLocationId ?? "all"}`}
      companyId={selectedCompany.id}
      assignedLocationId={selectedCompany.assignedLocationId}
      basePath={basePath}
      canExport={exportAccess.allowed}
      params={params}
      sackId={detail ? Number(detail) : undefined}
      compared={[...new Set(ids.map(Number))]}
      navigate={navigate}
    />
  );
}

type Props = {
  companyId: number;
  assignedLocationId?: number | null;
  basePath: string;
  canExport: boolean;
  params: URLSearchParams;
  sackId?: number;
  compared: number[];
  navigate: (href: string) => void;
};

function Report({
  companyId,
  assignedLocationId,
  basePath,
  canExport,
  params,
  sackId,
  compared,
  navigate,
}: Props) {
  const applied = readProfitFilters(params, assignedLocationId);
  const filterQuery = profitQuery(applied, sackId, compared);
  filterQuery.set("companyId", String(companyId));
  const queryKey = filterQuery.toString();
  const [page, setPage] = useState({ key: queryKey, offset: 0 });
  const offset = page.key === queryKey ? page.offset : 0;
  const [group, setGroup] = useState<Group>("Sacks");
  const [selection, setSelection] = useState<{ key: string; ids: number[] }>({
    key: queryKey,
    ids: [],
  });
  const selected = selection.key === queryKey ? selection.ids : [];
  const [error, setError] = useState("");
  const report = useQuery({
    queryKey: ["retail-sack-profitability", companyId, queryKey, offset],
    queryFn: async ({ signal }): Promise<SackProfitReport> => {
      const request = new URLSearchParams(queryKey);
      request.set("offset", String(sackId ? 0 : offset));
      request.set("limit", String(pageSize));
      request.set("itemOffset", String(sackId ? offset : 0));
      request.set("itemLimit", String(pageSize));
      const scope = captureCompanyReadSnapshot();
      assertCompanyReadSnapshot(scope);
      const result = await getJson<SackProfitReport>(
        endpoint + "?" + request,
        signal,
      );
      assertCompanyReadSnapshot(scope);
      return result;
    },
    staleTime: 0,
    retry: false,
  });
  const locations = useQuery({
    queryKey: ["retail-locations", companyId],
    queryFn: ({ signal }) => getJson<Location[]>("/api/locations", signal),
    enabled: !assignedLocationId,
    staleTime: 60_000,
    retry: false,
  });
  const data = report.isError ? undefined : report.data;
  const detail = sackId ? data?.rows[0] : undefined;
  const rowCount = sackId ? data?.itemTotal : data?.total;
  useEffect(() => {
    if (rowCount !== undefined && offset > 0 && offset >= rowCount) {
      setPage({
        key: queryKey,
        offset: Math.max(0, Math.floor((rowCount - 1) / pageSize) * pageSize),
      });
    }
  }, [rowCount, offset, queryKey]);
  function open(
    filters: ProfitFilters,
    id?: number,
    comparison: number[] = [],
  ) {
    const query = profitQuery(filters, id, comparison);
    // Preserve the comparison when following a sack, so Back to comparison restores it.
    if (id && comparison.length) query.set("sackIds", comparison.join(","));
    setError("");
    setPage({ key: "", offset: 0 });
    setSelection({ key: "", ids: [] });
    navigate(profitHref(basePath, companyId, query));
  }
  return (
    <main className="mx-auto max-w-[1700px] space-y-4 p-3 pb-16 sm:p-5 md:p-6">
      <PageHeader
        title={
          detail
            ? detail.sackReference + " profitability"
            : "Sack profitability"
        }
        icon={<ChartNoAxesCombined className="h-6 w-6" />}
        subtitle={
          detail
            ? [
                detail.supplierName,
                detail.baleType || "Unspecified bale type",
                detail.articleCode,
                detail.importDate,
                detail.status,
              ]
                .filter(Boolean)
                .join(" · ")
            : "Compare realized gross profit and remaining inventory at original sack cost."
        }
        onBack={() =>
          sackId ? open(applied, undefined, compared) : navigate(basePath)
        }
      >
        {sackId && (
          <Button
            variant="outline"
            onClick={() => open(applied, undefined, compared)}
          >
            {compared.length ? "Back to comparison" : "All sacks"}
          </Button>
        )}
        <Button
          variant="outline"
          disabled={report.isFetching}
          onClick={() => {
            setError("");
            void report.refetch();
          }}
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
        <SackReportExcelButton
          companyId={companyId}
          path={endpoint + "/export?" + queryKey}
          allowed={canExport}
          disabled={!data?.total || report.isFetching}
          subject={
            sackId ? "sack " + sackId + " profitability" : "sack profitability"
          }
        />
      </PageHeader>
      <RetailSackProfitFilters
        key={queryKey}
        applied={applied}
        assignedLocationId={assignedLocationId}
        suppliers={data?.suppliers ?? []}
        baleTypes={data?.baleTypes ?? []}
        locations={locations.data ?? []}
        onApply={(filters) => open(filters, sackId, compared)}
      />
      {!!compared.length && !sackId && (
        <div className="flex items-center gap-3 text-sm">
          <span>Comparing {compared.length} selected sacks</span>
          <Button size="sm" variant="outline" onClick={() => open(applied)}>
            Show all sacks
          </Button>
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-md border p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {report.isLoading ? (
        <p role="status" className="p-4 text-sm">
          Loading sack profitability…
        </p>
      ) : report.isError ? (
        <p
          role="alert"
          className="rounded-md border p-4 text-sm text-destructive"
        >
          {report.error.message}
        </p>
      ) : data && !data.total ? (
        <p role="status" className="rounded-md border p-5 text-sm">
          {sackId
            ? "This sack has no reportable rows for the selected filters."
            : "No sacks match the selected filters."}
        </p>
      ) : (
        data && (
          <>
            {detail?.status === "reversed" && (
              <p className="rounded-md border bg-muted/40 p-3 text-sm">
                This receipt was reversed. Its original cost records the amount
                booked when the sack arrived. The reversal removed its inventory
                and excluded the receipt from comparisons.
              </p>
            )}
            <ProfitSummary totals={data.summary} />
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <span>
                Sold <strong>{reportNumber(data.summary.soldQuantity)}</strong>
              </span>
              <span>
                Remaining{" "}
                <strong>{reportNumber(data.summary.remainingQuantity)}</strong>
              </span>
              <span>
                Remaining inventory{" "}
                <strong>${reportNumber(data.summary.remainingCost)}</strong>
              </span>
              <span>
                In transit{" "}
                <strong>{reportNumber(data.summary.inTransitQuantity)}</strong>
              </span>
              <span>
                Written off{" "}
                <strong>
                  {reportNumber(data.summary.lostQuantity)} · $
                  {reportNumber(data.summary.lossCost)}
                </strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {sackId ? (
                <h2 className="font-semibold">Items by location</h2>
              ) : (
                <div
                  className="flex flex-wrap gap-1"
                  role="group"
                  aria-label="Compare by"
                >
                  {groups.map((g) => (
                    <Button
                      key={g}
                      variant={group === g ? "default" : "outline"}
                      size="sm"
                      aria-pressed={group === g}
                      onClick={() => setGroup(g)}
                    >
                      {g}
                    </Button>
                  ))}
                </div>
              )}
              {!sackId && group === "Sacks" && !!selected.length && (
                <Button
                  size="sm"
                  disabled={selected.length < 2}
                  onClick={() => open(applied, undefined, selected)}
                >
                  Compare selected ({selected.length})
                </Button>
              )}
            </div>
            {sackId ? (
              data.itemTotal ? (
                <ItemProfit totals={data.summary} items={data.items} />
              ) : (
                <p className="rounded-md border p-4 text-sm">
                  Item-level results appear after the sack contents are
                  available.
                </p>
              )
            ) : group === "Sacks" ? (
              <SackComparison
                rows={data.rows}
                totals={data.summary}
                selected={selected}
                onOpen={(id) => open(applied, id, compared)}
                onSelect={(id) => {
                  const ids = selected.includes(id)
                    ? selected.filter((s) => s !== id)
                    : [...selected, id];
                  if (ids.length > 200) {
                    setError("Choose up to 200 sacks to compare.");
                    return;
                  }
                  setSelection({ key: queryKey, ids });
                  setError("");
                }}
              />
            ) : (
              <GroupComparison
                group={group === "Suppliers" ? "Supplier" : "Bale type"}
                rows={group === "Suppliers" ? data.suppliers : data.baleTypes}
                totals={data.summary}
                onOpen={(key) => {
                  setGroup("Sacks");
                  const filters =
                    group === "Suppliers"
                      ? { ...applied, supplierId: key }
                      : {
                          ...applied,
                          baleType: key,
                          baleTypeMissing: key ? "" : "true",
                        };
                  open(filters, undefined, compared);
                }}
              />
            )}
            {(sackId
              ? data.itemTotal > pageSize
              : group === "Sacks" && data.total > pageSize) && (
              <ReportPagination
                offset={offset}
                count={sackId ? data.items.length : data.rows.length}
                total={sackId ? data.itemTotal : data.total}
                next={sackId ? data.nextItemOffset : data.nextOffset}
                onPage={(offset) => setPage({ key: queryKey, offset })}
              />
            )}
            <p className="text-xs text-muted-foreground">
              All amounts in USD. Net sales exclude tax and include refunds.
              COGS includes damaged returns that were never restocked. Remaining
              inventory includes pieces in transit. Totals cover every matching
              row.
            </p>
          </>
        )
      )}
    </main>
  );
}
