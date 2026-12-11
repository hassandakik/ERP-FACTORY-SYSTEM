import { useState } from "react";
import { BulkRenameDialog, StockImportDialog } from "./datatoolstab/DataToolsImportDialogs";
import { DataToolsView } from "./datatoolstab/DataToolsView";
import { SilentProductionDialog } from "./datatoolstab/SilentProductionDialog";
import { SilentTransferDialog } from "./datatoolstab/SilentTransferDialog";
import { dataToolsAccess, useDataToolsReferenceData } from "./datatoolstab/useDataToolsReferenceData";

type DataToolsDialog = "stockImport" | "silentTransfer" | "silentProduction" | "bulkRename";

/**
 * Settings > Data Tools. The page owns only the shared reference data, the location chosen on
 * the Import stock card and an "open" request counter per dialog; each dialog owns its own form.
 */
export function DataToolsTab() {
  const { selectedCompany, appMode, currentUserRole, locations, allStockItems } = useDataToolsReferenceData();
  const { canManageData, isDeveloperWorkspace } = dataToolsAccess(currentUserRole, appMode);
  const [stockLocationId, setStockLocationId] = useState("");
  const [openRequests, setOpenRequests] = useState<Record<DataToolsDialog, number>>({
    stockImport: 0,
    silentTransfer: 0,
    silentProduction: 0,
    bulkRename: 0,
  });
  const requestOpen = (dialog: DataToolsDialog) => () =>
    setOpenRequests((current) => ({ ...current, [dialog]: current[dialog] + 1 }));

  return (
    <DataToolsView
      selectedCompany={selectedCompany}
      appMode={appMode}
      canManageData={canManageData}
      isDeveloperWorkspace={isDeveloperWorkspace}
      locations={locations}
      stockLocationId={stockLocationId}
      onStockLocationChange={setStockLocationId}
      onOpenStockImport={requestOpen("stockImport")}
      onOpenSilentTransfer={requestOpen("silentTransfer")}
      onOpenSilentProduction={requestOpen("silentProduction")}
      onOpenBulkRename={requestOpen("bulkRename")}
    >
      {isDeveloperWorkspace && (
        <SilentProductionDialog
          openRequest={openRequests.silentProduction}
          locations={locations}
          allStockItems={allStockItems}
        />
      )}
      <SilentTransferDialog openRequest={openRequests.silentTransfer} locations={locations} />
      <StockImportDialog locationId={stockLocationId} openRequest={openRequests.stockImport} />
      <BulkRenameDialog openRequest={openRequests.bulkRename} />
    </DataToolsView>
  );
}
