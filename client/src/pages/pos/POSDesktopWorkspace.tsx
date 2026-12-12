// Desktop half of the ERP POS sale screen (composed in ./POS.tsx).
import { ShoppingCart } from "lucide-react";
import { SaleGrid, type SaleGridProps } from "./pos-components/SaleGrid";
import { InventoryPicker, type InventoryPickerProps } from "./pos-components/InventoryPicker";
import { PosWorkspaceColumns } from "./pos-components/PosWorkspaceColumns";
import { PosSaleGridWrap, PosSaleNotes, PosSalePanel } from "./pos-components/PosSaleLayout";
import type { PosCart } from "./sale/posSaleContracts";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export interface POSDesktopWorkspaceProps {
  gridProps: SaleGridProps;
  pickerProps: InventoryPickerProps;
  inventoryLoading: boolean;
  cart: Pick<PosCart, "rows" | "notes" | "setNotes">;
}

/** Desktop sale workspace: the line grid with the note, and the inventory picker beside it. */
export function POSDesktopWorkspace({
  gridProps,
  pickerProps,
  inventoryLoading,
  cart: { rows, notes, setNotes },
}: POSDesktopWorkspaceProps) {
  const { t: mt } = useModuleTranslation(posCatalog);
  const { t } = useApplicationLanguage();

  return (
    <PosWorkspaceColumns layout="erp">
      <PosSalePanel className="flex-1 overflow-y-auto">
        <PosSaleGridWrap>
          {inventoryLoading ? (
            <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground" aria-busy="true">
              {mt("pos.pOSDesktopWorkspace.loadingInventory")}
            </div>
          ) : (
            <SaleGrid {...gridProps} />
          )}
        </PosSaleGridWrap>
        <PosSaleNotes
          id="pos-desktop-notes"
          label={t("pos.modern.notes")}
          optionalLabel={t("pos.modern.optional")}
          placeholder={t("pos.modern.notesPlaceholder")}
          value={notes}
          onChange={setNotes}
          testId="input-notes"
        />
        {!rows.some((row) => row.stockItemId || row.itemName?.trim()) && (
          <div
            data-pos-empty-state="true"
            className="hidden lg:flex flex-1 flex-col items-center justify-center px-6 py-10 text-center"
          >
            <span data-pos-empty-icon="true">
              <ShoppingCart className="h-8 w-8" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-base font-semibold">{t("pos.modern.addItems")}</h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">{t("pos.modern.addItemsHint")}</p>
          </div>
        )}
      </PosSalePanel>
      <InventoryPicker {...pickerProps} />
    </PosWorkspaceColumns>
  );
}
