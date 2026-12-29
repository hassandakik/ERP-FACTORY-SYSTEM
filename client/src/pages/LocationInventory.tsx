import { useAuthenticatedUser } from "@/app/useAuthenticatedUser";
import { MhdToolbar } from "./location-inventory/mhd/MhdToolbar";
import { LocationInventoryMovementFilter } from "./location-inventory/LocationInventoryMovementFilter";
import type { AuthMe } from "@shared/apiTypes";
import { useCompany } from "@/contexts/CompanyContext";
import { useExistingRecordChangeAccess } from "@/hooks/useExistingRecordChangeAccess";
import { LocationInventoryPageHeader } from "./LocationInventoryPageHeader";
import { LocationInventoryAllStockView } from "./LocationInventoryAllStockView";
import { LocationInventoryBrowser } from "./LocationInventoryBrowser";
import { CreateLocationDialog, useCreateLocationDialog } from "./location-inventory/CreateLocationDialog";
import { NegativeStockDialog } from "./location-inventory/NegativeStockDialog";
import { RenameLocationDialog, useRenameLocationDialog } from "./location-inventory/RenameLocationDialog";
import { WhatsappGroupDialog } from "./location-inventory/WhatsappGroupDialog";
import { ArchiveGroupDialog, DeleteLocationDialog } from "./location-inventory/LocationConfirmDialogs";
import { StockMovementDialog } from "./location-inventory/StockMovementDialog";
import {
  useLocationPeriod,
  useLocationSelection,
  useLocationStockFilters,
} from "./location-inventory/useLocationBrowseState";
import { useLocationDirectory } from "./location-inventory/useLocationDirectory";
import { useLocationStock } from "./location-inventory/useLocationStock";
import { useAllStockView } from "./location-inventory/useAllStockView";
import { useWhatsappGroupDialog } from "./location-inventory/useWhatsappGroupDialog";
import { useArchiveGroupDialog, useDeleteLocationDialog } from "./location-inventory/useLocationConfirmDialogs";
import { useStockMovementDrill } from "./location-inventory/useStockMovementDrill";
import type { LocationRecordActions } from "./location-inventory/locationInventoryFeatureTypes";

/**
 * Composition root: each hook owns one concern (browsing state, reads, one dialog) and the
 * views receive only the typed slices they render.
 */
export default function LocationInventory({
  posUser,
  stockQueryEnabled = false,
}: { posUser?: AuthMe; stockQueryEnabled?: boolean } = {}) {
  const { user } = useAuthenticatedUser();
  const { selectedCompany, companies } = useCompany();
  const companyId = selectedCompany?.id;
  const filters = useLocationStockFilters();
  const period = useLocationPeriod();
  const selection = useLocationSelection(companyId, filters);
  const directory = useLocationDirectory({ posUser, companyId, selection });
  const stock = useLocationStock({ posUser, companyId, selection, filters, period });
  const allStock = useAllStockView(companyId, selection.showAllStock);
  const recordChanges = useExistingRecordChangeAccess();

  const createDialog = useCreateLocationDialog();
  const renameDialog = useRenameLocationDialog(selection.replaceLocation);
  const whatsappDialog = useWhatsappGroupDialog(directory.canManageWhatsapp, selection.replaceLocation);
  const deleteDialog = useDeleteLocationDialog(selection);
  const archiveDialog = useArchiveGroupDialog(selection);
  const movement = useStockMovementDrill();
  const actions: LocationRecordActions = {
    canChangeExistingRecords: recordChanges.allowed,
    canManageWhatsapp: directory.canManageWhatsapp,
    openRenameDialog: renameDialog.open,
    openWaGroupDialog: whatsappDialog.open,
    openDeleteDialog: deleteDialog.open,
    openArchiveDialog: archiveDialog.open,
  };

  return (
    <div className="flex flex-col min-h-0 h-full">
      <LocationInventoryPageHeader posUser={posUser} selection={selection} directory={directory} />

      <MhdToolbar
        userId={user?.id}
        key={companyId}
        active={posUser ? null : selectedCompany}
        companies={companies}
        rows={
          selection.showAllStock
            ? allStock.filteredCombinedRows
            : selection.group
              ? stock.filteredStockItems
              : selection.viewAllItems
                ? stock.allItemsFiltered
                : stock.inventory
        }
      >
        <LocationInventoryMovementFilter
          selectedLocationLocal={selection.location}
          viewAllItems={selection.viewAllItems}
          fromDate={period.fromDate}
          setFromDate={period.setFromDate}
          asOfDate={period.asOfDate}
          setAsOfDate={period.setAsOfDate}
        />

        <div className="flex-1 overflow-auto">
          {selection.showAllStock ? (
            <LocationInventoryAllStockView
              allStock={allStock}
              locations={directory.locations}
              categoriesList={directory.categoriesList}
              posUser={posUser}
              onBack={() => selection.setShowAllStock(false)}
              openMovement={movement.openMovement}
            />
          ) : (
            <LocationInventoryBrowser
              posUser={posUser}
              openMovement={!posUser && stockQueryEnabled ? movement.openMovement : undefined}
              selection={selection}
              filters={filters}
              period={period}
              stock={stock}
              directory={directory}
              actions={actions}
              openCreateLocation={createDialog.open}
            />
          )}
        </div>
      </MhdToolbar>
      {/* ── Dialogs ────────────────────────────────────────────────────────── */}
      <CreateLocationDialog {...createDialog.dialogProps} />
      <NegativeStockDialog
        open={selection.showNegativeStock && !selection.location}
        onClose={() => selection.setShowNegativeStock(false)}
        negativeStock={directory.negativeStock}
      />
      <RenameLocationDialog {...renameDialog.dialogProps} />
      <DeleteLocationDialog {...deleteDialog.dialogProps} />
      <ArchiveGroupDialog {...archiveDialog.dialogProps} />
      <WhatsappGroupDialog {...whatsappDialog.dialogProps} />
      <StockMovementDialog {...movement.dialogProps} stockQueryEnabled={!posUser && stockQueryEnabled} />
    </div>
  );
}
