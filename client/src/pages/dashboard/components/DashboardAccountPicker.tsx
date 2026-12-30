import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";
import { cn } from "@/lib/utils";

export interface DashboardAccountPickerProps<Key extends string | number> {
  title: string;
  options: { key: Key; name: string }[];
  /** The empty string or 0 when nothing is picked. */
  selected: Key;
  onSelect: (key: Key) => void;
  onSave: () => void;
  saving: boolean;
  disabled: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listOpen: boolean;
  onListOpenChange: (open: boolean) => void;
  testIds: { add: string; select: string; save: string };
}

/** The Add button of a cash list, with the dialog that picks an account for it. */
export function DashboardAccountPicker<Key extends string | number>(props: DashboardAccountPickerProps<Key>) {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className="gap-1 rounded-full bg-foreground/5 px-3"
          disabled={props.disabled}
          data-testid={props.testIds.add}
        >
          <Plus className="h-3.5 w-3.5" />
          {t("dashboard.add")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{props.title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <AccountSelect {...props} />
          <Button
            onClick={props.onSave}
            disabled={!props.selected || props.saving}
            className="w-full"
            data-testid={props.testIds.save}
          >
            {props.saving ? t("dashboard.adding") : t("dashboard.addAccount")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AccountSelect<Key extends string | number>(props: DashboardAccountPickerProps<Key>) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const picked = props.options.find((option) => option.key === props.selected);
  const id = `dashboard-${props.testIds.select}`;
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium">
        {t("dashboard.account")}
      </label>
      <Popover open={props.listOpen} onOpenChange={props.onListOpenChange}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={props.listOpen}
            className="w-full justify-between"
            id={id}
            data-testid={props.testIds.select}
          >
            {picked?.name || t(props.selected ? "dashboard.selectAccount" : "dashboard.searchAccounts")}
            <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-full p-0" align="start">
          <Command>
            <CommandInput placeholder={t("dashboard.searchAccounts")} />
            <CommandList>
              <CommandEmpty>{t("dashboard.noAccountFound")}</CommandEmpty>
              <CommandGroup>
                {props.options.map((option) => (
                  <CommandItem
                    key={option.key}
                    value={option.name}
                    onSelect={() => {
                      props.onSelect(option.key);
                      props.onListOpenChange(false);
                    }}
                  >
                    <Check
                      className={cn("me-2 h-4 w-4", option.key === props.selected ? "opacity-100" : "opacity-0")}
                    />
                    {option.name}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}
