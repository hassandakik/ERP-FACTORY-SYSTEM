import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MasterBaleInventory } from "./MasterBaleInventory";
import { MasterBaleEditor, useMasterBaleEditor } from "./MasterBaleEditor";
import { Button } from "@/components/ui/button";
import { MasterBaleFilters, useMasterBaleFilters } from "./MasterBaleFilters";
import { PaginationBar } from "@/components/PaginationBar";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { apiRequest } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import FactoryRefSacPanel from "./FactoryRefSacPanel";
import { MasterBaleColumnFilters, useMasterBaleListQuery } from "./MasterBaleColumnFilters";
import { type MasterBaleOptions, type MasterBalePage, type MasterBaleRow } from "@shared/factoryMasterBaleContracts";

const endpoint = "/api/factory/master-bales";
const PAGE_SIZE = 50; // The Master Bale endpoint returns up to 50 rows per page.
export default function FactoryMasterBales({ companyId }: { companyId: number }) {
  const [selectedMaster, setSelectedMaster] = useState<MasterBaleRow | null>(null);
  const [page, setPage] = useState(1);

  const model = useMasterBaleFilters(setPage);
  const { search, product, location, from, to } = model;
  const invalidDates = !!from && !!to && from > to;
  const filters = { companyId, search, product, location, from, to };
  const { query, rules } = useMasterBaleListQuery(endpoint, filters, page, setPage);
  const options = useQuery<MasterBaleOptions>({
    queryKey: companyQueryKey(endpoint + "/options", companyId),
    queryFn: async () => (await apiRequest("GET", endpoint + "/options?expectedCompanyId=" + companyId)).json(),
  });
  const list = useQuery<MasterBalePage>({
    queryKey: companyQueryKey(endpoint, companyId, query.toString()),
    queryFn: async () => (await apiRequest("GET", endpoint + "?" + query.toString())).json(),
    enabled: !invalidDates,
  });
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
  const renderMasterBaleColumnFilters = () => !invalidDates && list.data && (list.isSuccess || list.data.rows.length > 0) && (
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
          page={page}
          pageSize={PAGE_SIZE}
          pageItemCount={list.data.rows.length}
          hasMore={list.data.hasMore}
          isPending={list.isFetching}
          noun="master bales"
          onPageChange={setPage}
        />
      </>
    );
  return (
    <section className="space-y-4 p-4 sm:p-6" data-testid="factory-master-bales">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Master Bales &amp; REF SACs</h2>
          <p className="text-sm text-muted-foreground">
            Independent stock. Creating a master bale does not deduct raw materials.
          </p>
        </div>
        {canManage && (
          <Button className="min-h-11" onClick={startCreate} disabled={pending}>
            Add Master Bale
          </Button>
        )}
      </div>
      {options.isError && (
        <ErrorState
          title="Could not load factory products and locations"
          description={options.data ? "Showing the last loaded filter options." : options.error?.message}
          actionLabel="Retry"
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
      {invalidDates && <p role="alert">From date must be before or equal to To date.</p>}
      {!invalidDates && list.isPending && <LoadingState title="Loading master bales…" />}
      {!invalidDates && list.isError && (
        <ErrorState
          title="Could not load master bales"
          description={list.data ? "Showing the last loaded master bales." : list.error?.message}
          actionLabel="Retry"
          onAction={() => void list.refetch()}
          actionPending={list.isFetching}
        />
      )}
      {renderMasterBaleColumnFilters()}
    </section>
  );
}
