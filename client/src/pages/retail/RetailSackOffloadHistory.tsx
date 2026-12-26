import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { getJson, type Location } from "./retailInventoryTypes";
import type { Event } from "./retailSackOffloadSelection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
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

  const [offset, setOffset] = useState(0);
  const history = useQuery<{ rows: Event[]; nextOffset: number | null }>({
    queryKey: ["retail-sack-offload-history", companyId, sackId, offset],
    queryFn: ({ signal }) =>
      getJson(
        `/api/retail/sack-intake/${sackId}/offloads?` +
          new URLSearchParams({ companyId: String(companyId), offset: String(offset), limit: "30" }),
        signal
      ),
    enabled: active,
    retry: false,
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
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 30))}>
              {t("retail.retailSackOffloadHistory.previous")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={history.data?.nextOffset == null}
              onClick={() => setOffset(history.data?.nextOffset ?? 0)}
            >
              {t("retail.retailSackOffloadHistory.next")}
            </Button>
          </div>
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
