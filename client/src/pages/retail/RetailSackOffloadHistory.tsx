import { PaginationBar } from "@/components/PaginationBar";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { DataTable } from "@/components/ui/data-table";
import { getJson, type Location } from "./retailInventoryTypes";
import type { Event } from "./retailSackOffloadSelection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
const PAGE_SIZE = 30;
type HistoryPage = { rows: Event[]; nextOffset: number | null };
const eventsOf = (response: HistoryPage) => response.rows;
const eventKey = (event: Event) => event.operationId;
const mergeEvents = (_first: HistoryPage, rows: Event[], last: HistoryPage): HistoryPage => ({ ...last, rows });

export function OffloadHistory({
  companyId,
  sackId,
  locations,
  active,
}: {
  companyId: number;
  sackId: number;
  locations: Location[];
  active: boolean;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const [page, setPage] = useState(1);
  const history = useLoadedPages({
    page,
    onPageChange: setPage,
    scope: `${companyId}|${sackId}`,
    rowsOf: eventsOf,
    rowKey: eventKey,
    merge: mergeEvents,
    pageQuery: (requestedPage) => {
      const offset = (requestedPage - 1) * PAGE_SIZE;
      const params = { companyId: String(companyId), offset: String(offset), limit: String(PAGE_SIZE) };
      return {
        queryKey: ["retail-sack-offload-history", companyId, sackId, offset],
        queryFn: ({ signal }): Promise<HistoryPage> =>
          getJson(`/api/retail/sack-intake/${sackId}/offloads?${new URLSearchParams(params)}`, signal),
        enabled: active,
        retry: false,
      };
    },
  });
  const name = (id: number) => locations.find((l) => l.id === id)?.name ?? `Location #${id}`;
  return (
    <section className="space-y-2 rounded-lg border p-3">
      <h4 className="font-semibold">{t("retail.retailSackOffloadHistory.offloadHistory")}</h4>
      {history.isError ? (
        <ErrorText role="alert" className="text-sm text-destructive">
          {history.error.message}
        </ErrorText>
      ) : history.isLoading ? (
        <p className="text-sm">{t("retail.retailSackOffloadHistory.loading")}</p>
      ) : (
        <>
          <MovementTable rows={history.data?.rows ?? []} name={name} />
          <PaginationBar
            page={page}
            loadedCount={history.data?.rows.length ?? 0}
            hasMore={history.data?.nextOffset != null}
            onPageChange={setPage}
            loadMore={history.loadMore}
          />
        </>
      )}
    </section>
  );
}

function MovementTable({ rows, name }: { rows: Event[]; name: (id: number) => string }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <DataTable
      columns={[
        { id: "event", header: t("retail.dateEvent"), cell: (row) => `${row.offloadDate} · #${row.operationId}` },
        {
          id: "destination",
          header: t("retail.destination"),
          cell: (row) => `${name(row.fromLocationId)} → ${name(row.toLocationId)}`,
        },
        { id: "pieces", header: t("retail.pieces"), value: (row) => row.movedQuantity },
        { id: "value", header: t("retail.exactValue"), cell: (row) => `USD ${row.movedValue}` },
        {
          id: "journal",
          header: t("retail.journal"),
          cell: (row) => (row.voucherId ? `#${row.voucherId} · USD ${row.bookedValue}` : t("retail.noSeparateJournal")),
        },
      ]}
      rows={rows}
      rowKey={(row) => row.operationId}
      emptyMessage={t("retail.noOffloadMovementsRecorded")}
    />
  );
}
