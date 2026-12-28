import { PaginationBar } from "@/components/PaginationBar";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { useRecordChangeMutation } from "@/hooks/useRecordChangeMutation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { formatCount, formatKg } from "@/lib/format";
import { formatMoneyDisplay, formatUsd } from "@/lib/moneyDisplay";
import type { MasterBaleRow } from "@shared/factoryMasterBaleContracts";
import type {
  RefSacGenerate,
  RefSacPage,
  RefSacPrice,
  RefSacReceipt,
  RefSacVoid,
} from "@shared/factoryRefSacContracts";
import { RefSacGenerationForm } from "./RefSacGenerationForm";
import { RefSacRows } from "./RefSacRows";
import { RefSacLabelControls } from "./RefSacLabelControls";
import { useRefSacLabelPrinting } from "./useRefSacLabelPrinting";
import { invalidateRefSacReports } from "./invalidateRefSacReports";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

const endpoint = "/api/factory/master-bales";
type RefSacRow = RefSacPage["rows"][number];
const refSacRows = (response: RefSacPage) => response.rows;
const refSacRowKey = (row: RefSacRow) => row.id;
const mergeRefSacRows = (first: RefSacPage, rows: RefSacRow[], last: RefSacPage): RefSacPage => ({
  ...first,
  rows,
  hasMore: last.hasMore,
});
type Props = { companyId: number; master: MasterBaleRow; onClose: () => void; canManage: boolean };

export default function FactoryRefSacPanel({ companyId, master, onClose, canManage }: Props) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const [page, setPage] = useState(1);
  const [selectedRefs, setSelectedRefs] = useState<string[]>([]);
  const [latestRefs, setLatestRefs] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const queryClient = useQueryClient();
  const url = endpoint + "/" + master.id + "/ref-sacs";
  const printing = useRefSacLabelPrinting(companyId, url);
  const query = useLoadedPages({
    page,
    onPageChange: setPage,
    scope: `${companyId}|${master.id}`,
    rowsOf: refSacRows,
    rowKey: refSacRowKey,
    merge: mergeRefSacRows,
    pageQuery: (requestedPage) => ({
      queryKey: companyQueryKey(url, companyId, requestedPage),
      queryFn: async (): Promise<RefSacPage> =>
        (await apiRequest("GET", url + "?expectedCompanyId=" + companyId + "&page=" + requestedPage)).json(),
      staleTime: 0,
      // Keep the generation draft and retry identity mounted while a master bale's list reloads.
      placeholderData: (previous) => previous,
    }),
  });
  const refresh = async () => {
    await Promise.all([
      invalidateRefSacReports(),
      queryClient.invalidateQueries({ queryKey: companyQueryKey(endpoint, companyId) }),
      queryClient.invalidateQueries({ queryKey: companyQueryKey(url, companyId) }),
    ]);
  };
  const showError = (error: unknown) => {
    setMessageIsError(true);
    setMessage(error instanceof Error ? error.message : t("factory-stock.unableToCompleteRef"));
  };
  const showSuccess = (value: string) => {
    setMessageIsError(false);
    setMessage(value);
  };
  const generate = useRecordChangeMutation({
    mutationFn: async (body: RefSacGenerate) => (await apiRequest("POST", url, body)).json() as Promise<RefSacReceipt>,
    onSuccess: async (receipt) => {
      printing.clear();
      setLatestRefs(receipt.references);
      showSuccess(
        receipt.replayed
          ? factoryStockText("factory-stock.previouslyGenerated", { references: receipt.references.join(", ") })
          : factoryStockText("factory-stock.generated", { references: receipt.references.join(", ") })
      );
      setPage(1);
      await refresh();
    },
    onError: async (error) => {
      showError(error);
      await refresh();
    },
  });
  const price = useRecordChangeMutation({
    mutationFn: async ({ id, body }: { id: number; body: RefSacPrice }) => apiRequest("PATCH", url + "/" + id, body),
    onSuccess: async () => {
      printing.clear();
      showSuccess(factoryStockText("factory-stock.sellingPriceUpdated"));
      await refresh();
    },
    onError: async (error) => {
      showError(error);
      await refresh();
    },
  });
  const voidSack = useRecordChangeMutation({
    mutationFn: async ({ id, body }: { id: number; body: RefSacVoid }) =>
      apiRequest("POST", url + "/" + id + "/void", body),
    onSuccess: async (_result, variables) => {
      printing.clear();
      const reference = query.data?.rows.find((row) => row.id === variables.id)?.referenceNumber;
      if (reference) {
        setSelectedRefs((old) => old.filter((ref) => ref !== reference));
        setLatestRefs((old) => old.filter((ref) => ref !== reference));
      }
      showSuccess(factoryStockText("factory-stock.refSacVoidedWeightReturned"));
      await refresh();
    },
    onError: async (error) => {
      showError(error);
      await refresh();
    },
  });
  const pending = generate.isPending || price.isPending || voidSack.isPending || printing.pending;
  const controlsPending = pending || query.isPlaceholderData;
  const data = query.data;
  const { mayManage, visibleRefs, toggleRef } = resolveRefActions(canManage, data, setSelectedRefs);

  return (
    <section className="space-y-4 p-4 sm:p-6" data-testid="factory-ref-sac-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            {tNode("factory-stock.refSacs", { referenceNumber: master.referenceNumber })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {master.productName} · {master.locationName}
          </p>
        </div>
        <RefreshSection pending={pending} query={query} onClose={onClose} />
      </div>
      {renderRoleStatus(message, messageIsError)}
      {query.isError && <p role="alert">{t("factory-stock.unableToLoadRef")}</p>}
      {!data && query.isPending && <p role="status">{t("factory-stock.loadingRefSacs")}</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-live="polite">
            {originalWeight(data)}
          </div>
          {mayManage && (
            <RefSacGenerationForm
              companyId={companyId}
              remainingWeightKg={data.remainingWeightKg}
              pending={controlsPending}
              onGenerate={async (body) => {
                setMessage("");
                await generate.mutateAsync(body);
              }}
            />
          )}
          {mayManage && (
            <RefSacLabelControls
              printing={printing}
              selected={selectedRefs}
              latest={latestRefs}
              visible={visibleRefs}
              availableCount={data.availableCount}
              disabled={controlsPending || query.isError}
              onSelectVisible={() => setSelectedRefs((old) => [...new Set([...old, ...visibleRefs])])}
              onClearSelection={() => setSelectedRefs([])}
            />
          )}
          {query.isPlaceholderData && (
            <p role="status" className="text-sm text-muted-foreground">
              {t("factory-stock.loadingRequestedPage")}
            </p>
          )}
          <RefSacRows
            companyId={companyId}
            data={data}
            canManage={mayManage}
            pending={controlsPending || query.isError}
            selectedReferences={selectedRefs}
            onSelectReference={toggleRef}
            onPrint={(reference) => printing.prepare({ selection: "selected", references: [reference] })}
            onPrice={async (id, body) => {
              setMessage("");
              await price.mutateAsync({ id, body });
            }}
            onVoid={async (id, body) => {
              setMessage("");
              await voidSack.mutateAsync({ id, body });
            }}
          />
          <PaginationBar
            page={page}
            loadedCount={data.rows.length}
            hasMore={data.hasMore}
            onPageChange={setPage}
            loadMore={query.loadMore}
          />
        </>
      )}
    </section>
  );
}
function originalWeight(data: RefSacPage) {
  return [
    [factoryStockText("factory-stock.originalWeight"), formatKg(data.master.originalWeightKg, 3, 3)],
    [factoryStockText("factory-stock.allocatedWeight"), formatKg(data.allocatedWeightKg, 3, 3)],
    [factoryStockText("factory-stock.remainingWeight"), formatKg(data.remainingWeightKg, 3, 3)],
    [factoryStockText("factory-stock.availableSacks"), formatCount(data.availableCount)],
    [factoryStockText("factory-stock.soldSacks"), formatCount(data.soldCount)],
    [
      factoryStockText("factory-stock.availableSellingValue"),
      data.availableValue.length
        ? data.availableValue
            .map((v) =>
              formatMoneyDisplay(v.sellingValue, {
                currency: v.currencyCode,
                showCurrencyCode: v.currencyCode !== "USD",
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })
            )
            .join(" / ")
        : formatUsd(0),
    ],
  ].map(([label, value]) => (
    <div key={label} className="min-w-0 rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="break-words text-lg font-semibold tabular-nums">{value}</p>
    </div>
  ));
}

function resolveRefActions(
  canManage: boolean,
  data: RefSacPage | undefined,
  setSelectedRefs: React.Dispatch<React.SetStateAction<string[]>>
) {
  const mayManage = canManage && data?.canManage === true;
  const visibleRefs =
    data?.rows.filter((row) => !row.voidedAt && row.soldSaleId == null).map((row) => row.referenceNumber) ?? [];
  const toggleRef = (reference: string, checked: boolean) =>
    setSelectedRefs((old) => (checked ? [...new Set([...old, reference])] : old.filter((ref) => ref !== reference)));
  return { mayManage, visibleRefs, toggleRef };
}

function renderRoleStatus(message: string, messageIsError: boolean) {
  return (
    message && (
      <p role={messageIsError ? "alert" : "status"} className="break-words rounded-md border p-3 text-sm">
        {message}
      </p>
    )
  );
}

function RefreshSection({
  pending,
  query,
  onClose,
}: {
  pending: boolean;
  query: { isFetching: boolean; refetch: () => Promise<unknown> };
  onClose: Props["onClose"];
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        className="min-h-11"
        disabled={pending || query.isFetching}
        onClick={() => void query.refetch()}
      >
        {t("factory-stock.refresh")}
      </Button>
      <Button variant="outline" className="min-h-11" disabled={pending} onClick={onClose}>
        {t("factory-stock.backToMasterBales")}
      </Button>
    </div>
  );
}
