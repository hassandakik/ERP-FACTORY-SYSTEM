import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MasterBaleInventory } from "./MasterBaleInventory";
import { MasterBaleEditor, useMasterBaleEditor } from "./MasterBaleEditor";
import { Button } from "@/components/ui/button";
import { MasterBaleFilters, useMasterBaleFilters } from "./MasterBaleFilters";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { PaginationBar } from "@/components/PaginationBar";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { apiRequest } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import FactoryRefSacPanel from "./FactoryRefSacPanel";
import { MasterBaleColumnFilters, useMasterBaleListQuery } from "./MasterBaleColumnFilters";
import { type MasterBaleOptions, type MasterBalePage, type MasterBaleRow } from "@shared/factoryMasterBaleContracts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

const endpoint = "/api/factory/master-bales";
const baleRowsOf = (response: MasterBalePage) => response.rows;
const baleRowKey = (row: MasterBaleRow) => row.id;
/** The endpoint sends no total; only the last loaded page knows whether more follow. */
const mergeBaleRows = (first: MasterBalePage, rows: MasterBaleRow[], last: MasterBalePage): MasterBalePage => ({
  ...first,
  rows,
  hasMore: last.hasMore,
});

function useMasterBalePages(options: {
  companyId: number;
  pageParams: (page: number) => string;
  page: number;
  setPage: (page: number) => void;
  enabled: boolean;
}) {
  const { companyId, pageParams, page, setPage, enabled } = options;
  return useLoadedPages({
    page,
    onPageChange: setPage,
    scope: JSON.stringify([companyId, pageParams(1)]),
    rowsOf: baleRowsOf,
    rowKey: baleRowKey,
    merge: mergeBaleRows,
    pageQuery: (requestedPage) => ({
      queryKey: companyQueryKey(endpoint, companyId, pageParams(requestedPage)),
      queryFn: async (): Promise<MasterBalePage> =>
        (await apiRequest("GET", endpoint + "?" + pageParams(requestedPage))).json(),
      enabled,
    }),
  });
}

export default function FactoryMasterBales({ companyId }: { companyId: number }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const [selectedMaster, setSelectedMaster] = useState<MasterBaleRow | null>(null);
  const [page, setPage] = useState(1);

  const model = useMasterBaleFilters(setPage);
  const { search, product, location, from, to } = model;
  const invalidDates = !!from && !!to && from > to;
  const filters = { companyId, search, product, location, from, to };
  const { pageParams, rules } = useMasterBaleListQuery(endpoint, filters, setPage);
  const options = useQuery<MasterBaleOptions>({
    queryKey: companyQueryKey(endpoint + "/options", companyId),
    queryFn: async () => (await apiRequest("GET", endpoint + "/options?expectedCompanyId=" + companyId)).json(),
  });
  const list = useMasterBalePages({ companyId, pageParams, page, setPage, enabled: !invalidDates });
  const canManage = options.data?.canManage === true;

  const { startCreate, startEdit, message, pending, failed, fields } = useMasterBaleEditor(
    companyId,
    endpoint,
    canManage,
    setPage
  );
  if (selectedMaster) {
    return (
      <FactoryRefSacPanel
        key={selectedMaster.id}
        companyId={companyId}
        master={selectedMaster}
        canManage={canManage}
        onClose={() => {
          setSelectedMaster(null);
          void list.refetch();
        }}
      />
    );
  }
  const renderMasterBaleColumnFilters = () =>
    !invalidDates &&
    list.data &&
    (list.isSuccess || list.data.rows.length > 0) && (
      <>
        <MasterBaleColumnFilters rules={rules} page={list.data} />
        <MasterBaleInventory
          rows={list.data.rows}
          canManage={canManage}
          pending={pending}
          setSelectedMaster={setSelectedMaster}
          startEdit={startEdit}
        />
        <PaginationBar
          {...list.pager}
          loadedCount={list.data.rows.length}
          hasMore={list.data.hasMore}
          noun={t("factory-stock.masterBales")}
        />
      </>
    );
  return (
    <section className="space-y-4 p-4 sm:p-6" data-testid="factory-master-bales">
      <MasterBalesRefSacsSection canManage={canManage} startCreate={startCreate} pending={pending} />
      {options.isError && (
        <ErrorState
          title={t("factory-stock.couldNotLoadFactory")}
          description={options.data ? t("factory-stock.showingTheLastLoaded") : options.error?.message}
          actionLabel={t("factory-stock.retry")}
          onAction={() => void options.refetch()}
          actionPending={options.isFetching}
        />
      )}
      {message && (
        <p role={failed ? "alert" : "status"} className="rounded-md border p-3 text-sm break-words">
          {message}
        </p>
      )}

      {canManage && <MasterBaleEditor fields={fields} options={options.data} />}
      <MasterBaleFilters model={model} options={options.data} />
      {invalidDates && <p role="alert">{t("factory-stock.fromDateMustBe")}</p>}
      {!invalidDates && list.isPending && <LoadingState title={t("factory-stock.loadingMasterBales")} />}
      {!invalidDates && list.isError && (
        <ErrorState
          title={t("factory-stock.couldNotLoadMaster")}
          description={list.data ? t("factory-stock.showingTheLastLoaded2") : list.error?.message}
          actionLabel={t("factory-stock.retry")}
          onAction={() => void list.refetch()}
          actionPending={list.isFetching}
        />
      )}
      {renderMasterBaleColumnFilters()}
    </section>
  );
}

function MasterBalesRefSacsSection({
  canManage,
  startCreate,
  pending,
}: {
  canManage: boolean;
  startCreate: ReturnType<typeof useMasterBaleEditor>["startCreate"];
  pending: ReturnType<typeof useMasterBaleEditor>["pending"];
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold">{t("factory-stock.masterBalesRefSacs")}</h2>
        <p className="text-sm text-muted-foreground">{t("factory-stock.independentStockCreatingA")}</p>
      </div>
      {canManage && (
        <Button className="min-h-11" onClick={startCreate} disabled={pending}>
          {t("factory-stock.addMasterBale")}
        </Button>
      )}
    </div>
  );
}
