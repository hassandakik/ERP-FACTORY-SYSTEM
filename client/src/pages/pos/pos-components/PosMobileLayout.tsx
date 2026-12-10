import { PosMobileNotes } from "./PosMobileNotes";
import { PosSaleSubmitButton } from "./PosSaleHeader";
import type { AuthMe } from "@shared/apiTypes";
import type {
  BankAccountRow,
  InventoryItem,
  LedgerPickerAccount,
  Location,
  PosMutationPending,
  SaleRow,
} from "./posTypes";
import type { PosItemSelectionOverrides } from "../hooks/usePosRowCalculations";
import { PosMobileItemSheet, type PosItemRateInfo } from "./PosMobileItemSheet";
import { usePosMobileLayoutModel } from "./PosMobileLayoutModel";
import { PosMobileCustomerSection } from "./PosMobileCustomerSection";
import { PosMobileProductPicker } from "./PosMobileProductPicker";
import { PosMobileCartLines } from "./PosMobileCartLines";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export interface PosMobileLayoutProps {
  posUser?: AuthMe | null;
  editVoucherId?: string;
  activeLocation: Location | null;
  allLocations: Location[];
  posAssignedLocations: Location[];
  posSelectedLocation: Location | null;
  setPosSelectedLocation: (loc: Location) => void;
  setSelectedLocation: (loc: Location) => void;
  saleDate: string;
  setSaleDate: (date: string) => void;
  paymentAccountType: string;
  setPaymentAccountType: (type: "bank" | "cash") => void;
  paymentAccountId: string | null;
  setPaymentAccountId: (id: string) => void;
  bankAccounts: BankAccountRow[];
  cashLedgerAccounts: LedgerPickerAccount[];
  isCreditSale: boolean;
  setIsCreditSale: (v: boolean) => void;
  mobileCustomerComboOpen: boolean;
  setMobileCustomerComboOpen: (v: boolean) => void;
  selectedCustomerId: string;
  setSelectedCustomerId: (id: string) => void;
  customerAccounts: LedgerPickerAccount[];
  searchTerm: string;
  setSearchTerm: (v: string) => void;
  mobileSearchInputRef: React.RefObject<HTMLInputElement | null>;
  inventory: InventoryItem[];
  selectItem: (item: InventoryItem, targetRowOverride?: number, overrides?: PosItemSelectionOverrides) => void;
  /** The POS stock rule; shows the zero-stock alert and returns false when the item may not be sold. */
  ensureItemSellable: (item: InventoryItem) => boolean;
  /** Default and reference prices for an item (the resolver the grid uses). */
  resolveItemRate: (item: InventoryItem) => PosItemRateInfo;
  rows: SaleRow[];
  setRows: React.Dispatch<React.SetStateAction<SaleRow[]>>;
  updateRow: (index: number, field: keyof SaleRow, value: string | number) => void;
  notes: string;
  setNotes: (v: string) => void;
  saveMutation: PosMutationPending;
  hasValidItems: boolean;
  disableSave?: boolean;
  handleSaveSale: () => void;
  formatDisplayAmount: (v: number) => string;
  isSpCompany?: boolean;
}

export function PosMobileLayout({
  posUser,
  editVoucherId,
  activeLocation,
  allLocations,
  posAssignedLocations,
  posSelectedLocation,
  setPosSelectedLocation,
  setSelectedLocation,
  saleDate,
  setSaleDate,
  paymentAccountType,
  setPaymentAccountType,
  paymentAccountId,
  setPaymentAccountId,
  bankAccounts,
  cashLedgerAccounts,
  isCreditSale,
  setIsCreditSale,
  mobileCustomerComboOpen,
  setMobileCustomerComboOpen,
  selectedCustomerId,
  setSelectedCustomerId,
  customerAccounts,
  searchTerm,
  setSearchTerm,
  mobileSearchInputRef,
  inventory,
  selectItem,
  ensureItemSellable,
  resolveItemRate,
  rows,
  setRows,
  updateRow,
  notes,
  setNotes,
  saveMutation,
  hasValidItems,
  disableSave,
  handleSaveSale,
  formatDisplayAmount,
  isSpCompany,
}: PosMobileLayoutProps) {
  const { tNode } = useModuleTranslation(posCatalog);

  const lockedPosEdit = Boolean(posUser && editVoucherId);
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

      <PosMobileCustomerSection
        posUser={posUser}
        lockedPosEdit={lockedPosEdit}
        activeLocation={activeLocation}
        allLocations={allLocations}
        setSelectedLocation={setSelectedLocation}
        posAssignedLocations={posAssignedLocations}
        posSelectedLocation={posSelectedLocation}
        setPosSelectedLocation={setPosSelectedLocation}
        saleDate={saleDate}
        setSaleDate={setSaleDate}
        isSpCompany={isSpCompany}
        isCreditSale={isCreditSale}
        setIsCreditSale={setIsCreditSale}
        mobileCustomerComboOpen={mobileCustomerComboOpen}
        setMobileCustomerComboOpen={setMobileCustomerComboOpen}
        selectedCustomerId={selectedCustomerId}
        customerAccounts={customerAccounts}
        setSelectedCustomerId={setSelectedCustomerId}
        paymentAccountType={paymentAccountType}
        setPaymentAccountType={setPaymentAccountType}
        paymentAccountId={paymentAccountId}
        setPaymentAccountId={setPaymentAccountId}
        bankAccounts={bankAccounts}
        cashLedgerAccounts={cashLedgerAccounts}
      />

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
              {m.validRows.length} {m.validRows.length === 1 ? "item" : "items"}{" "}
              {tNode("pos.posMobileLayout.qty", { quantity: m.quantity.toFixed(0) })}
            </p>
            <p className="truncate font-mono text-xl font-bold tabular-nums sm:text-2xl">
              {formatDisplayAmount(m.total)}
            </p>
          </div>
          <PosSaleSubmitButton
            className="min-h-12 min-w-34 shrink-0 px-5 text-base font-semibold"
            size="lg"
            onClick={handleSaveSale}
            disabled={saveMutation?.isPending || !hasValidItems || disableSave}
            data-testid="button-mobile-checkout"
            pending={Boolean(saveMutation?.isPending)}
            pendingLabel="Saving…"
            label={editVoucherId ? "Update Sale" : "Checkout"}
            showIcon={false}
          />
        </div>
      </div>
    </div>
  );
}
