import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import type { MasterBaleRow } from "@shared/factoryMasterBaleContracts";
import type { RefSacGenerate, RefSacPage, RefSacPrice, RefSacReceipt, RefSacVoid } from "@shared/factoryRefSacContracts";
import { RefSacGenerationForm } from "./RefSacGenerationForm";
import { RefSacRows } from "./RefSacRows";

const endpoint = "/api/factory/master-bales";
type Props = { companyId: number; master: MasterBaleRow; onClose: () => void; canManage: boolean };

export default function FactoryRefSacPanel({ companyId, master, onClose, canManage }: Props) {
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const queryClient = useQueryClient();
  const url = endpoint + "/" + master.id + "/ref-sacs";
  const queryKey = companyQueryKey(url, companyId, page);
  const query = useQuery<RefSacPage>({
    queryKey,
    queryFn: async () => (await apiRequest("GET", url + "?expectedCompanyId=" + companyId + "&page=" + page)).json(),
    staleTime: 0,
    // Keep the generation draft and retry identity mounted during pagination.
    placeholderData: (previous) => previous,
  });
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: companyQueryKey(endpoint, companyId) }),
      queryClient.invalidateQueries({ queryKey: companyQueryKey(url, companyId) }),
    ]);
  };
  const showError = (error: unknown) => {
    setMessageIsError(true);
    setMessage(error instanceof Error ? error.message : "Unable to complete REF SAC operation.");
  };
  const showSuccess = (value: string) => {
    setMessageIsError(false);
    setMessage(value);
  };
  const generate = useMutation({
    mutationFn: async (body: RefSacGenerate) => (await apiRequest("POST", url, body)).json() as Promise<RefSacReceipt>,
    onSuccess: async (receipt) => {
      showSuccess((receipt.replayed ? "Previously generated: " : "Generated: ") + receipt.references.join(", "));
      setPage(1);
      await refresh();
    },
    onError: async (error) => { showError(error); await refresh(); },
  });
  const price = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: RefSacPrice }) => apiRequest("PATCH", url + "/" + id, body),
    onSuccess: async () => { showSuccess("Selling price updated."); await refresh(); },
    onError: async (error) => { showError(error); await refresh(); },
  });
  const voidSack = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: RefSacVoid }) => apiRequest("POST", url + "/" + id + "/void", body),
    onSuccess: async () => { showSuccess("REF SAC voided; weight returned to the master bale."); await refresh(); },
    onError: async (error) => { showError(error); await refresh(); },
  });
  const pending = generate.isPending || price.isPending || voidSack.isPending;
  const controlsPending = pending || query.isPlaceholderData;
  const data = query.data;
  const mayManage = canManage && data?.canManage === true;

  return (
    <section className="space-y-4 p-4 sm:p-6" data-testid="factory-ref-sac-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-semibold">{master.referenceNumber} — REF SACs</h2>
          <p className="text-sm text-muted-foreground">{master.productName} · {master.locationName}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="min-h-11" disabled={pending || query.isFetching} onClick={() => void query.refetch()}>Refresh</Button>
          <Button variant="outline" className="min-h-11" disabled={pending} onClick={onClose}>Back to master bales</Button>
        </div>
      </div>
      {message && <p role={messageIsError ? "alert" : "status"} className="break-words rounded-md border p-3 text-sm">{message}</p>}
      {query.isError && <p role="alert">Unable to load REF SACs. Use Refresh to try again.</p>}
      {!data && query.isPending && <p role="status">Loading REF SACs…</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-live="polite">
            {[
              ["Original weight", data.master.originalWeightKg + " kg"],
              ["Allocated weight", data.allocatedWeightKg + " kg"],
              ["Remaining weight", data.remainingWeightKg + " kg"],
              ["Available sacks", String(data.availableCount)],
              ["Available selling value", data.availableValue.length ? data.availableValue.map((v) => v.currencyCode === "USD" ? "$" + v.sellingValue : v.sellingValue + " " + v.currencyCode).join(" / ") : "$0.00"],
            ].map(([label, value]) => <div key={label} className="min-w-0 rounded-lg border bg-card p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="break-words text-lg font-semibold">{value}</p></div>)}
          </div>
          {mayManage && <RefSacGenerationForm companyId={companyId} remainingWeightKg={data.remainingWeightKg} pending={controlsPending} onGenerate={async (body) => { setMessage(""); await generate.mutateAsync(body); }} />}
          {query.isPlaceholderData && <p role="status" className="text-sm text-muted-foreground">Loading requested page…</p>}
          <RefSacRows companyId={companyId} data={data} canManage={mayManage} pending={controlsPending}
            onPrice={async (id, body) => { setMessage(""); await price.mutateAsync({ id, body }); }}
            onVoid={async (id, body) => { setMessage(""); await voidSack.mutateAsync({ id, body }); }} />
          <div className="flex items-center justify-between gap-2">
            <Button variant="outline" className="min-h-11" disabled={page === 1 || query.isFetching || pending} onClick={() => setPage((old) => old - 1)}>Previous</Button>
            <span className="text-sm">Page {page}</span>
            <Button variant="outline" className="min-h-11" disabled={!data.hasMore || query.isFetching || pending} onClick={() => setPage((old) => old + 1)}>Next</Button>
          </div>
        </>
      )}
    </section>
  );
}
