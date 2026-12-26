import { PosMobileNotes } from "./PosMobileNotes";
import { PosSaleSubmitButton } from "./PosSaleHeader";
import type { SaleRow } from "./posTypes";
import type {
  PosCart,
  PosLineEditing,
  PosLocationChoice,
  PosSaleUser,
  PosSaveAction,
  PosSettlementController,
} from "../sale/posSaleContracts";
import { PosMobileItemSheet } from "./PosMobileItemSheet";
import { usePosMobileLayoutModel } from "./PosMobileLayoutModel";
import { PosMobileCustomerSection } from "./PosMobileCustomerSection";
import { PosMobileProductPicker } from "./PosMobileProductPicker";
import { PosMobileCartLines } from "./PosMobileCartLines";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export interface PosMobileLayoutProps {
  sale: PosSaleUser;
  location: PosLocationChoice;
  settlement: PosSettlementController;
  /** Item search and line edits (the same rules the desktop grid uses). */
  lines: PosLineEditing;
  cart: { rows: SaleRow[]; setRows: PosCart["setRows"]; notes: string; setNotes: (v: string) => void };
  mobileSearchInputRef: React.RefObject<HTMLInputElement | null>;
  save: PosSaveAction;
  formatDisplayAmount: (v: number) => string;
}

/** The phone and tablet sale screen: product search, sale settings, cart lines and the checkout bar. */
export function PosMobileLayout({
  sale,
  location,
  settlement,
  lines: { searchTerm, setSearchTerm, inventory, selectItem, ensureItemSellable, resolveItemRate, updateRow },
  cart: { rows, setRows, notes, setNotes },
  mobileSearchInputRef,
  save,
  formatDisplayAmount,
}: PosMobileLayoutProps) {
  const { tNode, t } = useModuleTranslation(posCatalog);

  const lockedPosEdit = Boolean(sale.posUser && sale.editVoucherId);
  const m = usePosMobileLayoutModel({ searchTerm, inventory, selectItem, ensureItemSellable, rows });

  return (
    <div
      data-pos-mobile-page="true"
      className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-y-contain lg:hidden"
    >
      <PosMobileProductPicker
        mobileSearchInputRef={mobileSearchInputRef}
        searchTerm={searchTerm}
        m={m}
        setSearchTerm={setSearchTerm}
        inventory={inventory}
      />

      <PosMobileCustomerSection sale={sale} lockedPosEdit={lockedPosEdit} location={location} settlement={settlement} />

      <PosMobileCartLines
        m={m}
        rows={rows}
        setRows={setRows}
        updateRow={updateRow}
        formatDisplayAmount={formatDisplayAmount}
      />

      <PosMobileNotes notes={notes} setNotes={setNotes} />

      <PosMobileItemSheet
        item={m.sheetItem}
        onOpenChange={(open) => {
          if (!open) m.setSheetItem(null);
        }}
        rateInfo={m.sheetItem ? resolveItemRate(m.sheetItem) : null}
        formatDisplayAmount={formatDisplayAmount}
        onAdd={m.addFromSheet}
        returnFocusRef={mobileSearchInputRef}
      />

      {/* Sticky inside the POS scroller (not viewport-fixed), so on a tablet with the sidebar pinned the
          bar spans the content column instead of painting over the sidebar footer. */}
      <div
        data-pos-mobile-checkout="true"
        className="sticky bottom-0 z-40 mt-auto border-t bg-background px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgba(0,0,0,0.08)] lg:hidden"
      >
        <div className="mx-auto flex w-full max-w-3xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">
              {m.validRows.length} {m.validRows.length === 1 ? t("pos.item") : t("pos.items2")}{" "}
              {tNode("pos.posMobileLayout.qty", { quantity: m.quantity.toFixed(0) })}
            </p>
            <p className="truncate font-mono text-xl font-bold tabular-nums sm:text-2xl">
              {formatDisplayAmount(m.total)}
            </p>
          </div>
          <PosSaleSubmitButton
            className="min-h-12 min-w-34 shrink-0 px-5 text-base font-semibold"
            size="lg"
            onClick={save.onSave}
            disabled={save.pending || !save.hasValidItems || save.blocked}
            data-testid="button-mobile-checkout"
            pending={save.pending}
            pendingLabel={t("pos.saving")}
            label={sale.editVoucherId ? t("pos.updateSale") : t("pos.checkout")}
            showIcon={false}
          />
        </div>
      </div>
    </div>
  );
}
