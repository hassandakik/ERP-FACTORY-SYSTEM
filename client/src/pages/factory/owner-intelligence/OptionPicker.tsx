import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryCatalog } from "@/i18n/catalog/factory";

export interface PickerOption {
  value: string;
  label: string;
}

type Props = {
  label: string;
  options: readonly PickerOption[];
  selected: readonly string[];
  onChange: (values: string[]) => void;
  multiple?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "data-testid"?: string;
};

/** A searchable list to choose one or several values from. */
export function OptionPicker({
  label,
  options,
  selected,
  onChange,
  multiple = false,
  placeholder,
  disabled,
  className,
  "data-testid": testId,
}: Props) {
  const { t } = useModuleTranslation(factoryCatalog);
  const [open, setOpen] = useState(false);
  const chosen = options.filter((option) => selected.includes(option.value)).map((option) => option.label);
  const choose = (value: string) => {
    if (multiple) {
      onChange(selected.includes(value) ? selected.filter((entry) => entry !== value) : [...selected, value]);
      return;
    }
    onChange([value]);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          disabled={disabled}
          className={cn("w-full min-w-0 justify-between font-normal", className)}
          data-testid={testId}
        >
          <span className={cn("truncate", chosen.length === 0 && "text-muted-foreground")}>
            {chosen.length === 0 ? (placeholder ?? label) : chosen.join(", ")}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 max-w-[calc(100vw-2rem)] p-0" align="start">
        <Command>
          <CommandInput placeholder={t("factory.ownerIntelligence.search")} />
          <CommandList>
            <CommandEmpty>{t("factory.ownerIntelligence.nothingFound")}</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={`${option.label} ${option.value}`}
                  onSelect={() => choose(option.value)}
                >
                  <Check
                    className={cn("me-2 h-4 w-4", selected.includes(option.value) ? "opacity-100" : "opacity-0")}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 wrap-break-word">{option.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
