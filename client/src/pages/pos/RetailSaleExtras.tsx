import { useEffect, useState } from "react";
import { NotebookPen, ShoppingCart } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";
import { retailCatalog } from "@/i18n/catalog/retail";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { RetailCustomerPicker } from "./RetailCustomerPicker";
import { RetailOrderDiscountControl } from "./RetailOrderDiscountControl";
import { PosSaleNotes } from "./pos-components/PosSaleLayout";
import type { useRetailPOSState } from "./useRetailPOSState";
import { money } from "./retailPosTypes";

type State = ReturnType<typeof useRetailPOSState>;
export type CustomerProps = Pick<State, "customer" | "selectCustomer" | "creditAmount" | "hasCreditTender">;
export function RetailSaleTitle({
  units,
  customer,
  selectCustomer,
  creditAmount,
  hasCreditTender,
}: CustomerProps & { units: number }) {
  const { t } = useModuleTranslation(posCatalog);
  const { t: rt } = useModuleTranslation(retailCatalog);
  return (
    <div className="space-y-3 px-4 pt-4">
      <div className="flex items-center gap-2">
        <ShoppingCart className="size-5 text-primary" />
        <h2 className="text-xl font-semibold">{t("pos.posMobileCartLines.currentSale")}</h2>
        <span
          data-testid="pos-cart-quantity"
          className="ms-auto rounded-full bg-primary/15 px-3 py-1 text-sm font-medium"
        >
          {rt("retail.retailInventoryCatalog.units", { qty: units })}
        </span>
      </div>
      <RetailCustomerPicker customer={customer} onSelect={selectCustomer} />
      {hasCreditTender && (
        <div className="text-xs font-medium text-warning-soft-foreground" data-testid="retail-credit-amount">
          {customer ? t("pos.onAccount", { money: money(creditAmount) }) : t("pos.chooseACustomerTo")}
        </div>
      )}
    </div>
  );
}

export function RetailSaleExtras({
  notes,
  setNotes,
  orderDiscount,
  pending,
}: Pick<State, "notes" | "setNotes" | "orderDiscount"> & { pending: boolean }) {
  const [open, setOpen] = useState(false);
  const { t } = useApplicationLanguage();
  const { t: mt } = useModuleTranslation(posCatalog);
  return (
    <div className="flex flex-wrap items-start gap-2 border-t pt-2">
      <button
        type="button"
        className="flex min-h-10 items-center gap-2 px-2 text-sm font-medium"
        data-retail-note
        aria-expanded={open}
        aria-keyshortcuts="Alt+n"
        title={mt("pos.notes") + " (Alt+N)"}
        onClick={() => setOpen(!open)}
      >
        <NotebookPen className="size-4 text-primary" />
        {notes ? mt("pos.notes") : mt("pos.browseAddNote")}
      </button>
      <div className={orderDiscount.open ? "basis-full" : "min-w-0 flex-1"}>
        <RetailOrderDiscountControl
          value={orderDiscount.draft}
          open={orderDiscount.open}
          onChange={orderDiscount.setDraft}
          onOpenChange={orderDiscount.setOpen}
          disabled={pending}
        />
      </div>
      {open && (
        <div className="basis-full">
          <PosSaleNotes
            id="retail-pos-notes"
            label={t("pos.modern.notes")}
            optionalLabel={t("pos.modern.optional")}
            placeholder={t("pos.modern.notesPlaceholder")}
            value={notes}
            maxLength={2000}
            onChange={setNotes}
            testId="retail-pos-notes"
          />
        </div>
      )}
    </div>
  );
}

function ignoresShortcut(e: KeyboardEvent) {
  return (
    e.defaultPrevented ||
    e.repeat ||
    e.ctrlKey ||
    e.metaKey ||
    document.querySelector('[role="dialog"],[role="alertdialog"],[role="listbox"]')
  );
}
export function useRetailShortcuts() {
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (ignoresShortcut(e)) return;
      const root = document.querySelector('[data-pos-sale-screen="retail"]');
      if (!root) return;
      if (e.key === "F2") {
        e.preventDefault();
        const scan = root.querySelector<HTMLInputElement>('[data-testid="retail-pos-scan"]');
        scan?.focus();
        scan?.select();
      } else if (e.altKey && ["i", "n"].includes(e.key.toLowerCase())) {
        e.preventDefault();
        root
          .querySelector<HTMLButtonElement>(
            e.key.toLowerCase() === "i" ? "[data-retail-filters]" : "[data-retail-note]"
          )
          ?.click();
      }
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
}
