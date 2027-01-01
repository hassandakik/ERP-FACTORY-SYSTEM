// Extracted from ./EditAccountDialog.tsx
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from "@/components/ui/command";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { AccountsLegacyModel } from "./useAccountsLegacyModel";
import type { Account } from "@/pages/accounts/accountTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function EditAccountParentGroupField({
  editForm,
  model,
  alterSelectedAccount,
}: {
  editForm: { model: AccountsLegacyModel }["model"]["editForm"];
  model: { model: AccountsLegacyModel }["model"];
  alterSelectedAccount: Account;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <FormField
      control={editForm.control}
      name="parentId"
      render={({ field }) => {
        const filteredGroups = model.groupOptions.filter((g) => g.id !== alterSelectedAccount?.accountId);
        const selectedGroup = filteredGroups.find((g) => g.id === field.value);
        return (
          <FormItem className="flex flex-col">
            <FormLabel>{t("accounts.parentGroup")}</FormLabel>
            <Popover open={model.parentGroupOpen} onOpenChange={model.setParentGroupOpen}>
              <PopoverTrigger asChild>
                <FormControl>
                  <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    className="w-full justify-between font-normal"
                    data-testid="select-alter-parent-group"
                  >
                    <span className="truncate">{selectedGroup ? selectedGroup.name : t("accounts.noGroup")}</span>
                    <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </FormControl>
              </PopoverTrigger>
              <PopoverContent className="w-[300px] p-0">
                <Command>
                  <CommandInput placeholder={t("accounts.searchGroups")} />
                  <CommandEmpty>{t("accounts.noGroupsFound")}</CommandEmpty>
                  <CommandGroup>
                    <CommandItem
                      value="__none__"
                      onSelect={() => {
                        field.onChange(null);
                        model.setParentGroupOpen(false);
                      }}
                    >
                      <Check className={cn("me-2 h-4 w-4", field.value == null ? "opacity-100" : "opacity-0")} />
                      {t("accounts.noGroup")}
                    </CommandItem>
                    {filteredGroups.map((g) => (
                      <CommandItem
                        key={g.id}
                        value={g.name}
                        onSelect={() => {
                          field.onChange(g.id);
                          model.setParentGroupOpen(false);
                        }}
                      >
                        <Check className={cn("me-2 h-4 w-4", field.value === g.id ? "opacity-100" : "opacity-0")} />
                        {g.name}
                      </CommandItem>
                    ))}
                  </CommandGroup>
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
