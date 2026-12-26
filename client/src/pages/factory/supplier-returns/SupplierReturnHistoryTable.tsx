/**
 * The posted supplier-return batches. The server lists the 200 newest, so
 * column rules travel as `headerFilters` and run in SQL before that cap; the
 * filtered answer reports how many batches matched. Rules belong to one
 * company and reset when it changes. Supplier credit and inventory reduction
 * are money and are never rule fields.
 */
import { API } from "@/lib/api/endpoints";
import { useState } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useCompany } from "@/contexts/CompanyContext";
import { formatCount } from "@/lib/formatNumber";
import { apiRequest } from "@/lib/queryClient";
import { ColumnFilterToolbar } from "@/pages/stock-ledger/columnFilterParts";
import { ServerHeaderFilterMenu, type ServerHeaderState } from "@/pages/stock-ledger/ServerHeaderFilterMenu";
import {
  supplierReturnHistoryHeaderContract,
  supplierReturnHistoryHeaderFields,
  supplierReturnHistoryHeaderKinds,
  type SupplierReturnHistoryHeaderField,
} from "@shared/supplierReturnHistoryHeaders";
import { money } from "./useFactorySupplierReturns";
import type { HistoryRow } from "./useFactorySupplierReturnsData";
import type { useFactorySupplierReturnsState } from "./useFactorySupplierReturnsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

const endpoint = API.suppliers.returnHistory.path;
type FilteredHistory = { rows: HistoryRow[]; total: number; unfilteredTotal: number };
type Props = Pick<
  ReturnType<typeof useFactorySupplierReturnsState>,
  "busy" | "copy" | "exportPostedBatch" | "exportingBatch" | "openBatch" | "selectedBatch"
> & { history: UseQueryResult<{ rows: HistoryRow[] }> };

function useHistoryRules() {
  const companyId = useCompany().selectedCompany?.id;
  const scope = String(companyId ?? "");
  const [rules, setRules] = useState({ scope, query: "" });
  const query = rules.scope === scope ? rules.query : "";
  const filtered = useQuery<FilteredHistory>({
    queryKey: [endpoint, companyId, "column-rules", query],
    queryFn: async () =>
      (await apiRequest("GET", `${endpoint}?${new URLSearchParams({ headerFilters: query })}`)).json(),
    enabled: Boolean(query && companyId),
  });
  const state: ServerHeaderState = {
    query,
    setQuery: (next: string) => setRules({ scope, query: next }),
    queryUrl: endpoint,
  };
  return { state, filtered: query ? filtered : null };
}

function HistoryRules({ copy, state, filtered }: ReturnType<typeof useHistoryRules> & Pick<Props, "copy">) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const labels: Record<SupplierReturnHistoryHeaderField, string> = {
    batch: copy.batch,
    date: copy.date,
    file: copy.fileReference,
    reason: t("factory-suppliers.returnReason"),
    by: copy.by,
    lines: copy.lines,
    bales: copy.balesRemoved,
  };
  const data = filtered?.data;
  return (
    <div className="px-4">
      <ColumnFilterToolbar
        testId="supplier-return-history-filters"
        label={t("factory-suppliers.returnHistoryColumnFilters")}
      >
        {supplierReturnHistoryHeaderFields.map((field) => (
          <ServerHeaderFilterMenu
            key={field}
            field={field}
            contract={supplierReturnHistoryHeaderContract}
            label={labels[field]}
            kind={supplierReturnHistoryHeaderKinds[field]}
            state={state}
            testId={`supplier-return-history-filter-${field}`}
            facetKey="supplier-return-history-header-facet"
            fallbackError={t("factory-suppliers.couldNotLoadColumn")}
          />
        ))}
      </ColumnFilterToolbar>
      {data && (
        <div
          className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
          role="status"
          data-testid="supplier-return-history-filtered"
        >
          <span>
            {t("factory-suppliers.ofBatchesMatch", {
              total: String(formatCount(data.total)),
              unfilteredTotal: String(formatCount(data.unfilteredTotal)),
            })}
            {data.total > data.rows.length
              ? ` ${t("factory-suppliers.showingTheNewest", { count: String(formatCount(data.rows.length)) })}`
              : ""}
          </span>
          <Button type="button" size="sm" variant="ghost" className="h-6 px-2" onClick={() => state.setQuery("")}>
            {t("factory-suppliers.clearColumnFilters")}
          </Button>
        </div>
      )}
    </div>
  );
}

export function SupplierReturnHistoryTable(props: Props) {
  const { busy, copy, exportPostedBatch, exportingBatch, history, openBatch, selectedBatch } = props;
  const rules = useHistoryRules();
  const source = rules.filtered ?? history;
  if (source.isLoading) return <p className="p-4 text-sm">{copy.loadingHistory}</p>;
  if (source.isError) return <p className="p-4 text-sm text-destructive">{copy.unavailable}</p>;
  const headings = [
    copy.batch,
    copy.date,
    copy.fileReference,
    copy.by,
    copy.lines,
    copy.balesRemoved,
    copy.supplierCredit,
    copy.inventoryReduction,
    copy.exportPreview,
  ];
  return (
    <>
      <HistoryRules {...rules} copy={copy} />
      <div className="overflow-x-auto">
        <MobileCardsTable className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              {headings.map((x) => (
                <th key={x} className="p-2 text-start">
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {source.data?.rows?.map((r) => (
              <tr key={r.id} className="border-t" data-testid={`supplier-return-batch-${r.id}`}>
                <td className="p-2">
                  <Button size="sm" variant="ghost" onClick={() => void openBatch(r.id)}>
                    #{r.id} {selectedBatch === r.id ? `(${copy.hide})` : `(${copy.view})`}
                  </Button>
                </td>
                <td className="p-2">{r.returnDate}</td>
                <td className="p-2">
                  {r.fileName || copy.manual}
                  <div className="text-muted-foreground text-xs">{r.reason}</div>
                </td>
                <td className="p-2">{r.createdBy}</td>
                <td className="p-2">{r.lineCount}</td>
                <td className="p-2 font-mono">{r.totalQty}</td>
                <td className="p-2 font-mono">{money(r.supplierCreditUsd)}</td>
                <td className="p-2 font-mono">{money(r.inventoryReductionUsd)}</td>
                <td className="p-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || exportingBatch !== null}
                    onClick={() => void exportPostedBatch(r)}
                  >
                    <Download className="h-4 w-4 me-1" />
                    {exportingBatch === r.id ? copy.exporting : copy.postedExcel}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </MobileCardsTable>
      </div>
    </>
  );
}
