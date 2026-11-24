import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import type { AuthMe } from "@shared/apiTypes";
import { ErrorState } from "@/components/ui/page-state";
import { usePOSState } from "./POSUsePOSState";
import { exportPosTransaction } from "./posTransactionExport";
import { POSSaleView } from "./POSSaleView";

export default function POS(props: { posUser?: AuthMe; editVoucherId?: string }) {
  const state = usePOSState(props);
  const {
    activeLocation,
    allLocations,
    editVoucher,
    editVoucherId,
    inventoryError,
    // Always bind a concrete array before rendering the POS location picker.
    // This also covers initial query hydration for cashier sessions.
    posAssignedLocations: assignedPosLocations = [],
    posLocationsLoading,
    posUser,
    refetchInventory,
    rows,
    setSelectedLocation,
    toast,
  } = state;

  // ── Admin/dev: export the current edit-mode transaction to Excel ───────────
  async function handleExportTransaction() {
    return await exportPosTransaction({ rows, toast, editVoucher, editVoucherId });
  }

  // Never enable Update until the original receipt and its location are loaded.
  const editNotReady = Boolean(editVoucherId && (!editVoucher || activeLocation?.id !== editVoucher.locationId));
  // ── Early returns ─────────────────────────────────────────────────────────
  if (posUser && posLocationsLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 gap-4">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        <p className="text-muted-foreground text-sm">Loading location...</p>
      </div>
    );
  }

  if (inventoryError) {
    return (
      <div className="p-4 md:p-6">
        <ErrorState
          title="Inventory unavailable"
          description="POS inventory could not be loaded for this location. Your sale draft is preserved; retry to continue."
          actionLabel="Retry inventory"
          onAction={refetchInventory}
        />
      </div>
    );
  }

  if (posUser && !posLocationsLoading && assignedPosLocations.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 gap-2">
        <p className="font-semibold">No location assigned</p>
        <p className="text-muted-foreground text-sm">Contact your administrator to be assigned to a location.</p>
      </div>
    );
  }

  if (!activeLocation && !posUser && !editVoucherId) {
    return (
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 sm:p-8">
        <PageHeader title="Point of Sale" subtitle="Choose the location to sell from." showBackButton={false} />
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-3">
          {allLocations.map((loc) => (
            <Card
              key={loc.id}
              role="button"
              tabIndex={0}
              className="cursor-pointer p-5 hover-elevate focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:p-6"
              onClick={() => setSelectedLocation(loc)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setSelectedLocation(loc);
                }
              }}
              data-testid={`card-pos-location-${loc.id}`}
            >
              <h3 className="text-lg font-bold">{loc.name}</h3>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <POSSaleView
      state={state}
      assignedPosLocations={assignedPosLocations}
      editNotReady={editNotReady}
      handleExportTransaction={handleExportTransaction}
    />
  );
}
