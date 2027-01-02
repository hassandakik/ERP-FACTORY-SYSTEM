// Desktop half of the ERP POS sale screen (composed in ./POS.tsx).
import type { ReactNode } from "react";
import { ShoppingCart } from "lucide-react";
import { SaleGrid, type SaleGridProps } from "./pos-components/SaleGrid";
import { InventoryPicker, type InventoryPickerProps } from "./pos-components/InventoryPicker";
import { PosSaleSubmitButton } from "./pos-components/PosSaleHeader";
import { PosWorkspaceColumns } from "./pos-components/PosWorkspaceColumns";
import { PosSaleGridWrap, PosSaleNotes, PosSalePanel } from "./pos-components/PosSaleLayout";
import type { PosCart, PosSaveAction } from "./sale/posSaleContracts";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export interface POSDesktopWorkspaceProps {
  gridProps: SaleGridProps;
  pickerProps: InventoryPickerProps;
  inventoryLoading: boolean;
  cart: Pick<PosCart, "rows" | "notes" | "setNotes">;
  /** The sale settings: place, date, payment and customer. */
  checkout: ReactNode;
  save: PosSaveAction;
  /** True while changing a saved sale. */
  editing: boolean;
}

/** Desktop sale workspace: the items to pick, and beside them the current sale with its settings and total. */
export function POSDesktopWorkspace({
  gridProps,
  pickerProps,
  inventoryLoading,
  cart: { rows, notes, setNotes },
  checkout,
  save,
  editing,
}: POSDesktopWorkspaceProps) {
  const { t: mt } = useModuleTranslation(posCatalog);
  const { t } = useApplicationLanguage();

  return (
    <PosWorkspaceColumns layout="erp">
      <InventoryPicker {...pickerProps} />
      <PosSalePanel className="overflow-hidden">
        <h2 className="shrink-0 border-b px-4 py-3.5 text-base font-semibold">{mt("pos.currentSale")}</h2>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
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
              className="hidden lg:flex flex-1 flex-col items-center justify-center px-6 py-6 text-center"
            >
              <span data-pos-empty-icon="true">
                <ShoppingCart className="h-8 w-8" aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-base font-semibold">{t("pos.modern.addItems")}</h2>
              <p className="mt-2 max-w-sm text-sm text-muted-foreground">{t("pos.modern.addItemsHint")}</p>
            </div>
          )}
        </div>
        <div className="shrink-0 border-t">
          {checkout}
          <div className="p-4 pt-0">
            <PosSaleSubmitButton
              className="h-11 w-full text-base"
              onClick={save.onSave}
              disabled={save.pending || !save.hasValidItems || save.blocked}
              data-testid="button-save-sale"
              pending={save.pending}
              pendingLabel={mt("pos.saving2")}
              label={editing ? mt("pos.update2") : mt("pos.completeSale")}
            />
          </div>
        </div>
      </PosSalePanel>
    </PosWorkspaceColumns>
  );
}
