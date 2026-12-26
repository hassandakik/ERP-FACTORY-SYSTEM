// Extracted from ./RetailPOS.tsx
import { CalendarDays, MapPin, Wallet } from "lucide-react";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { PosCheckoutField, PosCheckoutPanel } from "./pos-components/PosCheckoutPanel";
import { RetailPaymentAccountPicker } from "./RetailPaymentAccountSelect";
import { RetailCustomerPicker } from "./RetailCustomerPicker";
import { money } from "./retailPosTypes";
import { useRetailPOSState } from "./useRetailPOSState";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export function RetailPOSPosCheckoutPanel({
  creditAmount,
  customer,
  hasCreditTender,
  isPosRole,
  locations,
  paymentAccounts,
  settlementAccount,
  selectCustomer,
  selectedLocation,
  setSettlementAccount,
  setSelectedLocation,
  t,
}: Pick<
  ReturnType<typeof useRetailPOSState>,
  | "creditAmount"
  | "customer"
  | "hasCreditTender"
  | "isPosRole"
  | "locations"
  | "paymentAccounts"
  | "settlementAccount"
  | "selectCustomer"
  | "selectedLocation"
  | "setSettlementAccount"
  | "setSelectedLocation"
> &
  Pick<ReturnType<typeof useApplicationLanguage>, "t">) {
  const { t: mt } = useModuleTranslation(posCatalog);

  return (
    <PosCheckoutPanel ariaLabel={t("pos.modern.saleSettings")}>
      <PosCheckoutField field="location" icon={MapPin} label={t("pos.modern.location")} htmlFor="retail-pos-location">
        <Select
          disabled={isPosRole}
          value={selectedLocation ? String(selectedLocation.id) : "__none__"}
          onValueChange={(v) => {
            const location = locations.find((entry) => entry.id === Number(v === "__none__" ? "" : v)) ?? null;
            setSelectedLocation(location);
          }}
        >
          <SelectTrigger id="retail-pos-location" className="h-9 min-w-[154px] max-w-[220px] text-sm">
            <SelectValue placeholder={mt("pos.retailPOSPosCheckoutPanel.selectLocation")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">{mt("pos.retailPOSPosCheckoutPanel.selectLocation")}</SelectItem>
            {locations.map((location) => (
              <SelectItem key={location.id} value={String(location.id)}>
                {location.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PosCheckoutField>
      <PosCheckoutField field="date" icon={CalendarDays} label={t("pos.modern.date")} htmlFor="retail-pos-date">
        <input
          id="retail-pos-date"
          type="date"
          className="block h-9 w-full rounded-md border bg-muted/40 px-3 font-mono text-sm"
          value={new Date().toLocaleDateString("sv-SE")}
          readOnly
          aria-label={mt("pos.retailPOSPosCheckoutPanel.saleDateSetByServerAt")}
          title={mt("pos.retailPOSPosCheckoutPanel.retailSalesUseTheActualCheckout")}
        />
      </PosCheckoutField>
      <PosCheckoutField field="account" icon={Wallet} label={t("pos.modern.account")} htmlFor="retail-pos-account">
        <RetailPaymentAccountPicker
          id="retail-pos-account"
          testId="retail-pos-account"
          className="block h-9 w-full rounded-md border bg-background px-3 text-sm"
          accounts={paymentAccounts}
          allowCredit
          customerName={customer?.legalName}
          value={settlementAccount}
          onValueChange={setSettlementAccount}
        />
      </PosCheckoutField>
      <div className="min-w-[190px] flex-1 xl:max-w-[350px]">
        <RetailCustomerPicker customer={customer} onSelect={selectCustomer} />
      </div>
      {hasCreditTender && (
        <span
          className="self-center text-xs font-medium text-warning-soft-foreground"
          data-testid="retail-credit-amount"
        >
          {customer ? mt("pos.onAccount", { money: money(creditAmount) }) : mt("pos.chooseACustomerTo")}
        </span>
      )}
    </PosCheckoutPanel>
  );
}
