import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { MapPin, User, ChevronDown, Check, CalendarDays, CreditCard, Wallet } from "lucide-react";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useState } from "react";
import { PosCheckoutField, PosCheckoutPanel } from "./PosCheckoutPanel";
import { PosLocationSelect, PosPaymentMethodSelect } from "./PosCheckoutSelects";
import type { PosLocationChoice, PosSaleUser, PosSettlementController } from "../sale/posSaleContracts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

export interface PosCheckoutStripProps {
  /** Who sells and whether a receipt is edited; Supplier Partner sales have no credit option. */
  sale: PosSaleUser;
  location: PosLocationChoice;
  settlement: PosSettlementController;
}

/** Desktop sale settings: shop, date, settlement account and credit customer. */
export function PosCheckoutStrip({
  sale: { posUser, editVoucherId, isSpCompany },
  location: {
    active: activeLocation,
    all: allLocations,
    assigned: posAssignedLocations,
    posSelected: posSelectedLocation,
    selectForPos: setPosSelectedLocation,
    selectForAdmin: setSelectedLocation,
  },
  settlement: {
    saleDate,
    setSaleDate,
    paymentAccountType,
    setPaymentAccountType,
    paymentAccountId,
    setPaymentAccountId,
    isCreditSale,
    setIsCreditSale,
    selectedCustomerId,
    setSelectedCustomerId,
    customerAccounts,
    bankAccounts,
    cashLedgerAccounts,
  },
}: PosCheckoutStripProps) {
  const { t: mt } = useModuleTranslation(posCatalog);

  const { t } = useApplicationLanguage();
  const lockedPosEdit = Boolean(posUser && editVoucherId);
  if (!activeLocation) return null;

  const renderPosPaymentMethodSelect = () =>
    lockedPosEdit ? (
      <PosCheckoutField field="method" icon={CreditCard} label={t("pos.modern.paymentMethod")}>
        <div
          className="rounded-md border border-input bg-muted/30 px-3 py-2 text-xs"
          data-testid="pos-edit-payment-locked"
        >
          {isCreditSale ? mt("pos.credit2") : mt("pos.originalPayment")} {mt("pos.posCheckoutStrip.unchanged")}
        </div>
      </PosCheckoutField>
    ) : (
      !isCreditSale && (
        <>
          <PosCheckoutField field="method" icon={CreditCard} label={t("pos.modern.paymentMethod")}>
            <PosPaymentMethodSelect
              value={paymentAccountType}
              onChange={setPaymentAccountType}
              locked={Boolean(posUser)}
              label={t("pos.modern.paymentMethod")}
              testId="select-account-type"
              className="w-24"
            />
          </PosCheckoutField>

          <PosCheckoutField field="account" icon={Wallet} label={t("pos.modern.account")}>
            <UnifiedAccountPicker
              options={(paymentAccountType === "bank"
                ? Array.isArray(bankAccounts)
                  ? bankAccounts
                  : []
                : cashLedgerAccounts
              ).flatMap((account) => (account.name?.trim() ? [{ value: String(account.id), name: account.name }] : []))}
              value={paymentAccountId || ""}
              onChange={setPaymentAccountId}
              disabled={!!posUser}
              placeholder={paymentAccountType === "bank" ? mt("pos.selectBank") : mt("pos.selectCash")}
              testId="select-payment-account"
              className="w-full sm:w-[180px]"
            />
          </PosCheckoutField>
        </>
      )
    );
  return (
    <PosCheckoutPanel ariaLabel={t("pos.modern.saleSettings")} desktopOnly>
      {/* Location — admin: full select; POS user: name badge or select if multiple */}
      <PosCheckoutField field="location" icon={MapPin} label={t("pos.modern.location")}>
        {!posUser ? (
          <PosLocationSelect
            locations={allLocations}
            value={activeLocation}
            onChange={setSelectedLocation}
            label={t("pos.modern.location")}
            testId="select-admin-location"
            className="w-full sm:w-[180px]"
            iconClassName="h-3.5 w-3.5 me-1 text-muted-foreground shrink-0"
          />
        ) : posAssignedLocations.length > 1 ? (
          <PosLocationSelect
            locations={posAssignedLocations}
            value={posSelectedLocation}
            onChange={setPosSelectedLocation}
            disabled={lockedPosEdit}
            label={t("pos.modern.location")}
            testId="select-pos-location-strip"
            className="w-full sm:w-[180px]"
            iconClassName="h-3.5 w-3.5 me-1 text-muted-foreground shrink-0"
          />
        ) : (
          <div className="flex items-center gap-1.5 h-9 px-3 rounded-md border border-input bg-muted/30 text-sm">
            <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <span className="font-medium">{activeLocation.name}</span>
          </div>
        )}
      </PosCheckoutField>

      <PosCheckoutField field="date" icon={CalendarDays} label={t("pos.modern.date")} htmlFor="pos-desktop-sale-date">
        <input
          id="pos-desktop-sale-date"
          type="date"
          value={saleDate}
          onChange={posUser ? undefined : (e) => setSaleDate(e.target.value)}
          readOnly={!!posUser}
          className={`h-9 px-3 rounded-md border border-input bg-background text-sm font-mono focus:outline-hidden focus:ring-2 focus:ring-ring ${posUser ? "opacity-60 cursor-not-allowed" : ""}`}
          data-testid="input-sale-date"
        />
      </PosCheckoutField>
      {renderPosPaymentMethodSelect()}

      {!isSpCompany && (
        <div className="flex items-center gap-2">
          <Switch
            id="credit-sale-strip"
            checked={isCreditSale}
            onCheckedChange={setIsCreditSale}
            disabled={lockedPosEdit}
            data-testid="toggle-credit-sale"
          />
          <Label htmlFor="credit-sale-strip" className="text-sm cursor-pointer">
            {mt("pos.posCheckoutStrip.credit")}
          </Label>
        </div>
      )}

      {!isSpCompany && isCreditSale && !lockedPosEdit && (
        <PosCreditCustomerPicker
          customerAccounts={customerAccounts}
          selectedCustomerId={selectedCustomerId}
          setSelectedCustomerId={setSelectedCustomerId}
        />
      )}
    </PosCheckoutPanel>
  );
}

/** The credit customer combobox; it owns its open state. */
function PosCreditCustomerPicker({
  customerAccounts,
  selectedCustomerId,
  setSelectedCustomerId,
}: Pick<PosSettlementController, "customerAccounts" | "selectedCustomerId" | "setSelectedCustomerId">) {
  const { t: mt } = useModuleTranslation(posCatalog);
  const [customerComboOpen, setCustomerComboOpen] = useState(false);
  return (
    <Popover open={customerComboOpen} onOpenChange={setCustomerComboOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="gap-2 font-normal" data-testid="select-customer">
          <User className="h-4 w-4 text-muted-foreground" />
          <span className="truncate max-w-[140px]">
            {selectedCustomerId
              ? customerAccounts.find((a) => String(a.id) === selectedCustomerId)?.name || mt("pos.customer")
              : mt("pos.selectCustomer")}
          </span>
          <ChevronDown className="h-4 w-4 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder={mt("pos.posCheckoutStrip.searchCustomer")} data-testid="input-customer-search" />
          <CommandList>
            <CommandEmpty>{mt("pos.posCheckoutStrip.noCustomerFound")}</CommandEmpty>
            <CommandGroup>
              {customerAccounts.map((acc) => (
                <CommandItem
                  key={acc.id}
                  value={acc.name ?? ""}
                  onSelect={() => {
                    setSelectedCustomerId(String(acc.id));
                    setCustomerComboOpen(false);
                  }}
                >
                  <Check
                    className={`me-2 h-4 w-4 shrink-0 ${selectedCustomerId === String(acc.id) ? "opacity-100" : "opacity-0"}`}
                  />
                  {acc.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
