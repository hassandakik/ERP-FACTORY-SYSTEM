import { Plus } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { CreateLocationDialog, useCreateLocationDialog } from "@/pages/location-inventory/CreateLocationDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";

/** Retail has its own inventory page, so its locations are created here instead of on Inventory. */
export function AddRetailLocationButton({ companyId }: { companyId: number | undefined }) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const queryClient = useQueryClient();
  const createLocation = useCreateLocationDialog(() => {
    void queryClient.invalidateQueries({ queryKey: ["retail-locations", companyId] });
    void queryClient.invalidateQueries({ queryKey: ["retail-transfer-options"] });
    void queryClient.invalidateQueries({ queryKey: ["retail-sack-location-options", companyId] });
  });
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="ms-auto gap-2"
        onClick={createLocation.open}
        data-testid="button-create-retail-location"
      >
        <Plus className="h-4 w-4" /> {t("location-inventory.addLocation")}
      </Button>
      <CreateLocationDialog {...createLocation.dialogProps} />
    </>
  );
}
