import { useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountingcreateCatalog } from "@/i18n/catalog/accountingcreate";
import type { AccountingForm, LedgerAccountOption } from "../types";

function GroupOption({
  value,
  label,
  selected,
  onSelect,
}: {
  value: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <CommandItem value={value} onSelect={onSelect}>
      <Check className={cn("me-2 h-4 w-4", selected ? "opacity-100" : "opacity-0")} />
      {label}
    </CommandItem>
  );
}

/** Searchable parent group of a new ledger account. The popover is modal so its list scrolls inside a dialog. */
export function ParentGroupField({
  form,
  groupAccounts,
}: {
  form: AccountingForm;
  groupAccounts: LedgerAccountOption[];
}) {
  const { t } = useModuleTranslation(accountingcreateCatalog);
  const [parentGroupOpen, setParentGroupOpen] = useState(false);
  return (
    <FormField
      control={form.control}
      name="parentId"
      render={({ field }) => {
        const selectedGroup = groupAccounts.find((g) => g.id === field.value);
        return (
          <FormItem className="flex flex-col">
            <FormLabel>{t("accountingcreate.parentGroup")}</FormLabel>
            <Popover modal open={parentGroupOpen} onOpenChange={setParentGroupOpen}>
              <PopoverTrigger asChild>
                <FormControl>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    className="w-full justify-between font-normal"
                    data-testid="select-parent"
                  >
                    <span className="truncate">
                      {selectedGroup ? selectedGroup.name : t("accountingcreate.noGroup")}
                    </span>
                    <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </FormControl>
              </PopoverTrigger>
              <PopoverContent className="w-[300px] p-0">
                <Command>
                  <CommandInput placeholder={t("accountingcreate.searchGroups")} />
                  <CommandList>
                    <CommandEmpty>{t("accountingcreate.noGroupsFound")}</CommandEmpty>
                    <CommandGroup>
                      <GroupOption
                        value="__none__"
                        label={t("accountingcreate.noGroup")}
                        selected={field.value == null}
                        onSelect={() => {
                          field.onChange(undefined);
                          setParentGroupOpen(false);
                        }}
                      />
                      {groupAccounts.map((g) => (
                        <GroupOption
                          key={g.id}
                          value={g.name}
                          label={g.name}
                          selected={field.value === g.id}
                          onSelect={() => {
                            field.onChange(g.id);
                            setParentGroupOpen(false);
                          }}
                        />
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            <FormMessage />
          </FormItem>
        );
      }}
    />
  );
}
