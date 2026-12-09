import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { getJson, type Location } from "./retailInventoryTypes";
import type { Event } from "./retailSackOffloadSelection";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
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
      <h4 className="font-semibold">Offload history</h4>
      {history.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {history.error.message}
        </p>
      ) : history.isLoading ? (
        <p className="text-sm">Loading…</p>
      ) : (
        <>
          <MovementTable rows={history.data?.rows ?? []} name={name} />
          {!history.data?.rows.length && (
            <p className="text-sm text-muted-foreground">No offload movements recorded.</p>
          )}
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 30))}>
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={history.data?.nextOffset == null}
              onClick={() => setOffset(history.data?.nextOffset ?? 0)}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

function MovementTable({ rows, name }: { rows: Event[]; name: (id: number) => string }) {
  return (
    <div className="overflow-x-auto">
      <MobileCardsTable className="w-full text-left text-sm">
        <thead>
          <tr className="border-b">
            <th>Date / event</th>
            <th>Destination</th>
            <th>Pieces</th>
            <th>Exact value</th>
            <th>Journal</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr className="border-b" key={row.operationId}>
              <td className="py-2">
                {row.offloadDate} · #{row.operationId}
              </td>
              <td>
                {name(row.fromLocationId)} → {name(row.toLocationId)}
              </td>
              <td>{row.movedQuantity}</td>
              <td>USD {row.movedValue}</td>
              <td>{row.voucherId ? `#${row.voucherId} · USD ${row.bookedValue}` : "No separate journal"}</td>
            </tr>
          ))}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}
