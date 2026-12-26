import type { LedgerPickerAccount } from "@/pages/pos/pos-components/posTypes";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./PosMobileLayout.tsx
import { MapPin, User, ChevronDown, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { PosLocationSelect, PosPaymentMethodSelect } from "./PosCheckoutSelects";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useState } from "react";
import type { PosLocationChoice, PosSaleUser, PosSettlementController } from "../sale/posSaleContracts";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

/** Phone sale settings: shop, date, settlement account and credit customer. */
export function PosMobileCustomerSection({
  sale: { posUser, isSpCompany },
  lockedPosEdit,
  location: {
    active: activeLocation,
    all: allLocations,
    selectForAdmin: setSelectedLocation,
    assigned: posAssignedLocations,
    posSelected: posSelectedLocation,
    selectForPos: setPosSelectedLocation,
  },
  settlement: {
    saleDate,
    setSaleDate,
    isCreditSale,
    setIsCreditSale,
    selectedCustomerId,
    customerAccounts,
    setSelectedCustomerId,
    paymentAccountType,
    setPaymentAccountType,
    paymentAccountId,
    setPaymentAccountId,
    bankAccounts,
    cashLedgerAccounts,
  },
}: {
  sale: PosSaleUser;
  lockedPosEdit: boolean;
  location: PosLocationChoice;
  settlement: PosSettlementController;
}) {
  const { t } = useModuleTranslation(posCatalog);
  const [mobileCustomerComboOpen, setMobileCustomerComboOpen] = useState(false);

  const renderPosPaymentMethodSelect = () =>
    !isSpCompany && isCreditSale ? (
      <Popover open={mobileCustomerComboOpen} onOpenChange={setMobileCustomerComboOpen}>
        <MobileCustomerTrigger customerAccounts={customerAccounts} selectedCustomerId={selectedCustomerId} />
        <PopoverContent className="w-[min(22rem,calc(100vw-1rem))] p-0" align="start">
          <Command>
            <CommandInput placeholder={t("pos.posMobileCustomerSection.searchCustomer")} />
            <CommandList>
              <CommandEmpty>{t("pos.posMobileCustomerSection.noCustomerFound")}</CommandEmpty>
              <CommandGroup>
                {customerAccounts.map((account) => (
                  <CommandItem
                    key={account.id}
                    value={account.name ?? ""}
                    onSelect={() => {
                      setSelectedCustomerId(String(account.id));
                      setMobileCustomerComboOpen(false);
                    }}
                  >
                    <Check
                      className={`me-2 h-4 w-4 shrink-0 ${
                        selectedCustomerId === String(account.id) ? "opacity-100" : "opacity-0"
                      }`}
                    />
                    {account.name}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    ) : (
      /* Full row from sm: in a half-width cell the account select shrank to ~90px on
               tablets and showed "Sele…" instead of the account name. */
      <div className="grid min-w-0 grid-cols-[7rem_minmax(0,1fr)] gap-2 sm:col-span-2">
        <PosPaymentMethodSelect
          value={paymentAccountType}
          onChange={setPaymentAccountType}
          locked={Boolean(posUser)}
          label={t("pos.posMobileCustomerSection.paymentMethod")}
          testId="select-mobile-account-type"
          className="min-h-11 w-full"
        />
        <UnifiedAccountPicker
          options={(paymentAccountType === "bank"
            ? Array.isArray(bankAccounts)
              ? bankAccounts
              : []
            : cashLedgerAccounts
          ).flatMap((account) => (account.name?.trim() ? [{ value: String(account.id), name: account.name }] : []))}
          value={paymentAccountId || ""}
          onChange={setPaymentAccountId}
          disabled={Boolean(posUser)}
          placeholder={paymentAccountType === "bank" ? t("pos.selectBank") : t("pos.selectCash")}
          testId="select-mobile-payment-account"
          className="min-h-11 w-full min-w-0"
        />
      </div>
    );
  return (
    <section
      className="border-b bg-muted/10 px-3 py-3 sm:px-4"
      aria-label={t("pos.posMobileCustomerSection.saleSettings")}
    >
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {!posUser ? (
          <PosLocationSelect
            locations={allLocations}
            value={activeLocation}
            onChange={setSelectedLocation}
            label={t("pos.posMobileCustomerSection.location")}
            testId="select-mobile-location"
            className="min-h-11 w-full min-w-0"
            iconClassName="me-1 h-4 w-4 shrink-0 text-muted-foreground"
          />
        ) : posAssignedLocations.length > 1 ? (
          <PosLocationSelect
            locations={posAssignedLocations}
            value={posSelectedLocation}
            onChange={setPosSelectedLocation}
            disabled={lockedPosEdit}
            label={t("pos.posMobileCustomerSection.location")}
            testId="select-mobile-pos-location"
            className="min-h-11 w-full min-w-0"
            iconClassName="me-1 h-4 w-4 shrink-0 text-muted-foreground"
          />
        ) : (
          <div className="flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm">
            <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 truncate font-medium">{activeLocation?.name}</span>
          </div>
        )}

        <input
          type="date"
          value={saleDate}
          onChange={posUser ? undefined : (event) => setSaleDate(event.target.value)}
          readOnly={Boolean(posUser)}
          aria-label={t("pos.posMobileCustomerSection.saleDate")}
          className={`min-h-11 min-w-0 rounded-lg border border-input bg-background px-3 text-base font-mono outline-hidden focus:ring-2 focus:ring-ring ${
            posUser ? "cursor-not-allowed opacity-60" : ""
          }`}
          data-testid="input-mobile-sale-date"
        />
      </div>

      <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {!isSpCompany && (
          <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg border bg-background px-3">
            <Label htmlFor="mobile-credit-sale" className="cursor-pointer text-sm font-medium">
              {t("pos.posMobileCustomerSection.creditSale")}
            </Label>
            <Switch
              id="mobile-credit-sale"
              checked={isCreditSale}
              onCheckedChange={setIsCreditSale}
              disabled={lockedPosEdit}
              data-testid="toggle-mobile-credit-sale"
            />
          </div>
        )}
        {lockedPosEdit ? (
          <div
            className="flex min-h-11 items-center rounded-lg border bg-muted/30 px-3 text-sm"
            data-testid="pos-mobile-edit-payment-locked"
          >
            {isCreditSale ? t("pos.credit2") : t("pos.originalPayment")} {t("pos.posMobileCustomerSection.unchanged")}
          </div>
        ) : (
          renderPosPaymentMethodSelect()
        )}
      </div>
    </section>
  );
}

function MobileCustomerTrigger({
  customerAccounts,
  selectedCustomerId,
}: {
  customerAccounts: LedgerPickerAccount[];
  selectedCustomerId: string;
}) {
  const { t } = useModuleTranslation(posCatalog);
  return (
    <PopoverTrigger asChild>
      <Button
        variant="outline"
        className="min-h-11 w-full min-w-0 justify-start gap-2 font-normal"
        data-testid="select-mobile-customer"
      >
        <User className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-start">
          {selectedCustomerId
            ? customerAccounts.find((account) => String(account.id) === selectedCustomerId)?.name || t("pos.customer")
            : t("pos.selectCustomer")}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </Button>
    </PopoverTrigger>
  );
}
