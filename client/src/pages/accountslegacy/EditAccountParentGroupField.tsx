// Extracted from ./EditAccountDialog.tsx
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from "@/components/ui/command";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { AccountsLegacyModel } from "./useAccountsLegacyModel";
import type { Account } from "@/pages/accounts/accountTypes";

export function EditAccountParentGroupField({
  editForm,
  model,
  alterSelectedAccount,
}: {
  editForm: { model: AccountsLegacyModel }["model"]["editForm"];
  model: { model: AccountsLegacyModel }["model"];
  alterSelectedAccount: Account;
}) {
  return (
    <FormField
      control={editForm.control}
      name="parentId"
      render={({ field }) => {
        const filteredGroups = model.groupOptions.filter((g) => g.id !== alterSelectedAccount?.accountId);
        const selectedGroup = filteredGroups.find((g) => g.id === field.value);
        return (
          <FormItem className="flex flex-col">
            <FormLabel>Parent Group</FormLabel>
            <Popover open={model.parentGroupOpen} onOpenChange={model.setParentGroupOpen}>
              <PopoverTrigger asChild>
                <FormControl>
                  <Button
                    variant="outline"
                    role="combobox"
                    className="w-full justify-between font-normal"
                    data-testid="select-alter-parent-group"
                  >
                    <span className="truncate">{selectedGroup ? selectedGroup.name : "— No group —"}</span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </FormControl>
              </PopoverTrigger>
              <PopoverContent className="w-[300px] p-0">
                <Command>
                  <CommandInput placeholder="Search groups…" />
                  <CommandEmpty>No groups found.</CommandEmpty>
                  <CommandGroup>
                    <CommandItem
                      value="__none__"
                      onSelect={() => {
                        field.onChange(null);
                        model.setParentGroupOpen(false);
                      }}
                    >
                      <Check className={cn("mr-2 h-4 w-4", field.value == null ? "opacity-100" : "opacity-0")} />— No
                      group —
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
                        <Check className={cn("mr-2 h-4 w-4", field.value === g.id ? "opacity-100" : "opacity-0")} />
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
