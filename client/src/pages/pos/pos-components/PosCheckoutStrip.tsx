import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { MapPin, User, ChevronDown, Check, CalendarDays, CreditCard, Wallet } from "lucide-react";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import type { AuthMe } from "@shared/apiTypes";
import type { BankAccountRow, LedgerPickerAccount, Location } from "./posTypes";
import { PosCheckoutField, PosCheckoutPanel } from "./PosCheckoutPanel";
import { PosLocationSelect, PosPaymentMethodSelect } from "./PosCheckoutSelects";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

interface PosCheckoutStripProps {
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
  isCreditSale: boolean;
  setIsCreditSale: (v: boolean) => void;
  customerComboOpen: boolean;
  setCustomerComboOpen: (v: boolean) => void;
  selectedCustomerId: string;
  setSelectedCustomerId: (id: string) => void;
  customerAccounts: LedgerPickerAccount[];
  bankAccounts: BankAccountRow[];
  cashLedgerAccounts: LedgerPickerAccount[];
  /** Supplier Partner sales support cash/bank settlement like normal ERP POS — no credit option. */
  isSpCompany?: boolean;
}

export function PosCheckoutStrip({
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
  isCreditSale,
  setIsCreditSale,
  customerComboOpen,
  setCustomerComboOpen,
  selectedCustomerId,
  setSelectedCustomerId,
  customerAccounts,
  bankAccounts,
  cashLedgerAccounts,
  isSpCompany,
}: PosCheckoutStripProps) {
  const { t: mt } = useModuleTranslation(posCatalog);

  const { t } = useApplicationLanguage();
  const lockedPosEdit = Boolean(posUser && editVoucherId);
  if (!activeLocation) return null;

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
            className="w-[180px]"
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
            className="w-[180px]"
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

      {lockedPosEdit ? (
        <PosCheckoutField field="method" icon={CreditCard} label={t("pos.modern.paymentMethod")}>
          <div
            className="rounded-md border border-input bg-muted/30 px-3 py-2 text-xs"
            data-testid="pos-edit-payment-locked"
          >
            {isCreditSale ? "Credit" : "Original payment"} {mt("pos.posCheckoutStrip.unchanged")}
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
                ).flatMap((account) =>
                  account.name?.trim() ? [{ value: String(account.id), name: account.name }] : []
                )}
                value={paymentAccountId || ""}
                onChange={setPaymentAccountId}
                disabled={!!posUser}
                placeholder={paymentAccountType === "bank" ? "Select Bank" : "Select Cash"}
                testId="select-payment-account"
                className="w-[180px]"
              />
            </PosCheckoutField>
          </>
        )
      )}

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
        <Popover open={customerComboOpen} onOpenChange={setCustomerComboOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" className="gap-2 font-normal" data-testid="select-customer">
              <User className="h-4 w-4 text-muted-foreground" />
              <span className="truncate max-w-[140px]">
                {selectedCustomerId
                  ? customerAccounts.find((a) => String(a.id) === selectedCustomerId)?.name || "Customer"
                  : "Select customer…"}
              </span>
              <ChevronDown className="h-4 w-4 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-0" align="start">
            <Command>
              <CommandInput
                placeholder={mt("pos.posCheckoutStrip.searchCustomer")}
                data-testid="input-customer-search"
              />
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
      )}
    </PosCheckoutPanel>
  );
}
