import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
// Extracted from ./OffloadDialog.tsx: account and location pickers.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Location } from "@shared/schema";
import type { LedgerAccountOption } from "./offloadDialogTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offloadText, offloadCatalog } from "@/i18n/catalog/offload";

export interface AccountComboboxProps {
  value: string;
  onValueChange: (value: string) => void;
  accounts: LedgerAccountOption[];
  placeholder?: string;
  disabled?: boolean;
  testId?: string;
}

export function AccountCombobox({
  value,
  onValueChange,
  accounts,
  placeholder = offloadText("offload.selectAccount"),
  disabled = false,
  testId,
}: AccountComboboxProps) {
  // Subscribes so the default texts above follow the language.
  useModuleTranslation(offloadCatalog);
  return (
    <UnifiedAccountPicker
      options={accounts.map((account) => ({ value: String(account.id), name: account.name }))}
      value={value}
      onChange={onValueChange}
      placeholder={placeholder}
      disabled={disabled}
      testId={testId}
    />
  );
}

export interface LocationComboboxProps {
  value: string;
  onValueChange: (value: string) => void;
  locations: Pick<Location, "id" | "name">[];
  placeholder?: string;
  testId?: string;
}

export function LocationCombobox({
  value,
  onValueChange,
  locations,
  placeholder = offloadText("offload.selectLocation2"),
  testId,
}: LocationComboboxProps) {
  const { t } = useModuleTranslation(offloadCatalog);
  const [open, setOpen] = useState(false);
  const selectedLocation = locations.find((location) => location.id.toString() === value);
  const trigger = { role: "combobox", "aria-expanded": open, "aria-label": t("offload.destinationLocation") };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" {...trigger} className="w-full justify-between" data-testid={testId}>
          {selectedLocation ? selectedLocation.name : placeholder}
          <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-full p-0" align="start">
        <Command>
          <CommandInput placeholder={t("offload.searchLocations")} />
          <CommandList>
            <CommandEmpty>{t("offload.noLocationFound")}</CommandEmpty>
            <CommandGroup>
              {locations.map((location) => (
                <CommandItem
                  key={location.id}
                  value={location.name}
                  onSelect={() => {
                    onValueChange(location.id.toString());
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn("me-2 h-4 w-4", value === location.id.toString() ? "opacity-100" : "opacity-0")}
                  />
                  {location.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
