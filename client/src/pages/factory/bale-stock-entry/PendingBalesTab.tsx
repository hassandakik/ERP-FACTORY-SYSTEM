import { PRODUCTION_REPORT_LISTS } from "./productionReportInvalidations";
import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { useCompany } from "@/contexts/CompanyContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useToast } from "@/hooks/use-toast";
import { useSaveAction } from "@/hooks/use-save-action";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { formatNumber } from "@/lib/format";
import { isAutomaticPrinterMode } from "@/lib/zebraPrint";
import { balePrefix } from "@shared/baleArticleCodes";
import type { FactoryPendingBale, FactoryBaleProduct } from "@shared/schema";
import { printLabels } from "./StockEntryPrinting";
import { printPendingBales } from "./printPendingBales";
import { filterPendingBales, pendingDateRange } from "./pendingBaleFilters";
import { PendingBaleFilterControls, usePendingBaleFilters } from "./PendingBaleFilterControls";

type Pending = FactoryPendingBale & { referenceNumber: string };
type PrintBatch = {
  bales: (Parameters<typeof printLabels>[0][number] & { logoId: number | null; _product: FactoryBaleProduct })[];
  autoPriorityAllocations: NonNullable<Parameters<typeof printLabels>[7]>;
  automaticPriorityModeEnabled: boolean;
};
const path = "/api/factory/stock-entry/pending";

export function PendingBalesTab() {
  const { selectedCompany } = useCompany();
  return <PendingBalesPanel key={selectedCompany?.id} />;
}

function usePendingBalesPanel() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { selectedCompany } = useCompany();
  const request = getApiRequest(useAppMode());
  const [selected, setSelected] = useState<number[]>([]);
  const [search, setSearch] = useState("");
  const filterControls = usePendingBaleFilters(() => setSelected([]));
  const [condensed, setCondensed] = useState(false);
  const windows = useRef<{ a4: Window | null; sticker: Window | null } | null>(null);
  const query = useQuery<Pending[]>({
    queryKey: companyQueryKey(path, selectedCompany?.id),
    enabled: Boolean(selectedCompany?.id),
    queryFn: async () => (await request("GET", path)).json(),
  });
  const rows = filterPendingBales(query.data ?? [], filterControls.filters);
  const visible = rows.filter((row) =>
    (row.referenceNumber + " " + row.details.productName + " " + row.details.articleCode)
      .toLowerCase()
      .includes(search.toLowerCase())
  );
  const groups = useMemo(() => {
    const map = new Map<number, Pending[]>();
    for (const row of visible) map.set(row.details.productId, [...(map.get(row.details.productId) ?? []), row]);
    return [...map.values()];
  }, [visible]);
  const chosen = rows.filter((row) => selected.includes(row.id));
  const toggle = (ids: number[], checked: boolean) =>
    setSelected((old) => (checked ? [...new Set([...old, ...ids])] : old.filter((id) => !ids.includes(id))));
  const mutation = usePendingFinalization(windows, () => setSelected([]));
  return {
    t,
    filterControls,
    rows,
    visible,
    groups,
    chosen,
    toggle,
    selected,
    search,
    setSearch,
    condensed,
    setCondensed,
    mutation,
    windows,
    query,
  };
}
function PendingBalesPanel() {
  const model = usePendingBalesPanel();
  const { visible, groups, condensed, query, t } = model;
  const columns = pendingColumns(model);
  return (
    <div className="space-y-4 rounded-lg border p-4">
      <PendingBaleFilterControls {...model.filterControls} />
      <PendingBalesControls model={model} />
      {query.isError && (
        <Button variant="outline" onClick={() => void query.refetch()}>
          {t("factory-production.pendingRetry")}
        </Button>
      )}
      <DataTable
        columns={columns}
        rows={condensed ? groups : visible.map((row) => [row])}
        rowKey={(group) => group[0].id}
      />
    </div>
  );
}
type Model = ReturnType<typeof usePendingBalesPanel>;
function pendingColumns({ t, selected, visible, toggle, condensed }: Model) {
  const columns: DataTableColumn<Pending[]>[] = [
    {
      id: "select",
      header: (
        <Checkbox
          checked={visible.length > 0 && visible.every((row) => selected.includes(row.id))}
          onCheckedChange={(value) =>
            toggle(
              visible.map((row) => row.id),
              value === true
            )
          }
        />
      ),
      cell: (group) => (
        <Checkbox
          checked={group.every((row) => selected.includes(row.id))}
          onCheckedChange={(value) =>
            toggle(
              group.map((row) => row.id),
              value === true
            )
          }
        />
      ),
    },
    {
      id: "barcode",
      header: t("factory-production.pendingBarcode"),
      cell: (group) => (condensed ? group[0].details.articleCode : group[0].referenceNumber),
    },
    { id: "product", header: t("factory-production.product"), cell: (group) => group[0].details.productName },
    { id: "date", header: t("factory-production.productionDate"), cell: pendingDateRange },
    { id: "qty", header: t("factory-production.qty"), cell: (group) => group.length },
    {
      id: "kg",
      header: t("factory-production.totalKg"),
      cell: (group) => formatNumber(group.reduce((sum, row) => sum + Number(row.details.weightKg), 0)),
    },
    {
      id: "worker",
      header: t("factory-production.pendingWorker"),
      cell: (group) => (condensed ? "" : (group[0].details.workerName ?? "")),
    },
  ];
  return columns;
}
function PendingBalesControls({ model }: { model: Model }) {
  const { t, search, setSearch, rows, toggle, condensed, setCondensed, chosen, mutation, windows } = model;
  return (
    <div className="flex flex-wrap gap-2 items-center">
      <Input
        className="max-w-sm"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t("factory-production.pendingSearch")}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            const row = rows.find((row) => row.referenceNumber === search.trim().toUpperCase());
            if (row) {
              toggle([row.id], true);
              setSearch("");
            }
          }
        }}
      />
      <Button variant="outline" onClick={() => setCondensed(!condensed)}>
        {t(condensed ? "factory-production.pendingDetailed" : "factory-production.pendingCondensed")}
      </Button>
      <Button
        variant="outline"
        disabled={!chosen.length || mutation.isPending}
        onClick={() =>
          printPendingBales(chosen, {
            a4: null,
            sticker: isAutomaticPrinterMode() ? null : window.open("", "_blank"),
          })
        }
      >
        {t("factory-production.reprintPending")}
      </Button>
      <Button
        disabled={!chosen.length || chosen.length > 500 || mutation.isPending}
        onClick={() => {
          windows.current = isAutomaticPrinterMode()
            ? null
            : { a4: window.open("", "_blank"), sticker: window.open("", "_blank") };
          mutation.mutate(chosen.map((row) => row.id));
        }}
      >
        {t("factory-production.finalizePending")} ({chosen.length})
      </Button>
    </div>
  );
}

function usePendingFinalization(
  windows: React.RefObject<{ a4: Window | null; sticker: Window | null } | null>,
  onSaved: () => void
) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const { selectedCompany } = useCompany();
  const request = getApiRequest(useAppMode());
  const { toast } = useToast();
  return useSaveAction<{ batches: PrintBatch[] }, number[]>({
    mutationFn: async (ids) => (await request("POST", path, { pendingIds: ids })).json(),
    invalidate: [
      [path],
      ["/api/factory/stock-entry/in-stock"],
      ...PRODUCTION_REPORT_LISTS,
      ["/api/factory/customer-orders/loading-list"],
      ["/api/factory/customer-orders/loading-list/priority-scan-configs"],
      ["/api/factory/customer-orders/loading-list/priority-scan-route"],
    ],
    errorTitle: t("factory-production.stockEntryFailedLabels"),
    success: t("factory-production.stockEntryRecorded"),
    onFailed: () => {
      windows.current?.a4?.close();
      windows.current?.sticker?.close();
      windows.current = null;
    },
    onSaved: ({ batches }) => {
      // Preserve individual logo overrides even for two bales of the same product.
      const bales = batches.flatMap((batch) => batch.bales);
      const products = bales.map((bale) => bale._product);
      void printLabels(
        bales,
        [],
        products,
        null,
        request,
        toast,
        windows,
        batches.flatMap((batch) => batch.autoPriorityAllocations),
        batches.some((batch) => batch.automaticPriorityModeEnabled),
        balePrefix(selectedCompany?.name) === "H&M" ? "H&M" : undefined
      );
      onSaved();
    },
  });
}
