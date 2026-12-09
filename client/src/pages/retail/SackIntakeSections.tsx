import type { SackManagementModel } from "./useSackManagement";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FactorySackIntakeLookup } from "./FactorySackIntakeLookup";
import { ExternalSackReceiptFields } from "./ExternalSackReceiptFields";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
const fieldClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
function FactoryReservationFields({ model }: { model: SackManagementModel }) {
  const {
    companyId,
    reservations,
    suppliers,
    locations,
    supplierName,
    locationName,
    reservation,
    setReservation,
    availableReservations,
    chosen,
    disabled,
  } = model;
  return (
    <>
      <FactorySackIntakeLookup
        companyId={companyId}
        suppliers={suppliers.data ?? []}
        locations={locations.data ?? []}
        disabled={disabled}
        onReserved={(id) => setReservation(String(id))}
      />
      <label className="block text-sm">
        Reserved Factory bale
        <select
          className={fieldClass}
          value={reservation}
          disabled={disabled}
          onChange={(e) => setReservation(e.target.value)}
        >
          <option value="">Select a reservation</option>
          {availableReservations?.map((r) => (
            <option key={r.reservationId} value={r.reservationId}>
              {r.sackReference} — USD {r.totalCost}
            </option>
          ))}
        </select>
      </label>
      {reservations.isError && <p role="alert">Could not load Factory reservations.</p>}
      {reservations.isSuccess && !availableReservations?.length && (
        <p className="text-sm text-muted-foreground">No Factory reservations are available.</p>
      )}
      {chosen && (
        <p className="text-sm">
          Supplier: {supplierName(chosen.supplierId)} · Receiving: {locationName(chosen.locationId)} · USD{" "}
          {chosen.totalCost}
        </p>
      )}
    </>
  );
}
export function SackDraftSection({ model }: { model: SackManagementModel }) {
  const { error, suppliers, locations, source, setSource, external, save, valid, disabled } = model;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">Import sack</h3>
      <div className="flex flex-wrap gap-2">
        <Button
          variant={source === "factory" ? "default" : "outline"}
          disabled={disabled}
          onClick={() => setSource("factory")}
        >
          Factory dispatch
        </Button>
        <Button
          variant={source === "external" ? "default" : "outline"}
          disabled={disabled}
          onClick={() => setSource("external")}
        >
          External supplier
        </Button>
      </div>
      {source === "factory" ? (
        <FactoryReservationFields model={model} />
      ) : (
        <ExternalSackReceiptFields
          form={external}
          disabled={disabled}
          suppliers={suppliers.data ?? []}
          locations={locations.data ?? []}
        />
      )}
      <Button disabled={!valid || disabled} onClick={() => save.mutate()}>
        <Plus className="mr-2 h-4 w-4" />
        {save.isPending ? "Saving…" : "Save intake draft"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
export function SavedSacksSection({ model }: { model: SackManagementModel }) {
  const { setSelected, offset, setOffset, contentsBusy, offloadSack, list, supplierName, locationName } = model;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h3 className="font-semibold">Saved sacks</h3>
      {list.isLoading ? (
        <p>Loading…</p>
      ) : list.isError ? (
        <p role="alert">
          Could not load sacks.{" "}
          <Button variant="outline" onClick={() => void list.refetch()}>
            Retry
          </Button>
        </p>
      ) : (
        <div className="overflow-x-auto">
          <MobileCardsTable className="w-full text-left text-sm">
            <thead>
              <tr className="border-b">
                <th className="p-2">Reference</th>
                <th>Status</th>
                <th>Supplier</th>
                <th>Location</th>
                <th>Cost</th>
                <th>Voucher</th>
              </tr>
            </thead>
            <tbody>
              {list.data?.rows.map((row) => (
                <tr key={row.operationId} className="border-b">
                  <td className="p-2">
                    <Button
                      variant="ghost"
                      className="h-auto p-0 underline"
                      disabled={contentsBusy || offloadSack !== null}
                      onClick={() => setSelected(row.operationId)}
                    >
                      {row.sackReference}
                    </Button>
                  </td>
                  <td className="capitalize">{row.status.replaceAll("_", " ")}</td>
                  <td>{supplierName(row.supplierId)}</td>
                  <td>{locationName(row.locationId)}</td>
                  <td>
                    {row.currency} {row.totalCost}
                  </td>
                  <td>{row.voucherId ?? "Not posted"}</td>
                </tr>
              ))}
            </tbody>
          </MobileCardsTable>
          {list.isSuccess && !list.data.rows.length && (
            <p className="p-3 text-muted-foreground">No sack intakes yet.</p>
          )}
        </div>
      )}
      <div className="flex gap-2">
        <Button variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}>
          Previous
        </Button>
        <Button
          variant="outline"
          disabled={list.data?.nextOffset == null}
          onClick={() => setOffset(list.data?.nextOffset ?? 0)}
        >
          Next
        </Button>
      </div>
    </section>
  );
}
