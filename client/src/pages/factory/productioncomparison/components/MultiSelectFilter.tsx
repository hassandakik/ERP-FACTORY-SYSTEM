/**
 * MultiSelectFilter — extracted sub-component.
 *
 * Extracted from ProductionComparison.tsx during the Phase 4 god-file split.
 */
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

/** An option is either a plain string (value === label) or an explicit value/label pair. */
export type MultiSelectOption = string | { value: string; label: string };

export function MultiSelectFilter({
  options,
  selected,
  onChange,
  placeholder,
  allLabel,
  className,
  contentClassName,
  testId,
}: {
  options: MultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  allLabel: string;
  className?: string;
  /** Overrides the default dropdown width (w-52). */
  contentClassName?: string;
  testId?: string;
}) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const [open, setOpen] = useState(false);

  const normalized = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));

  const toggle = (value: string) => {
    if (selected.includes(value)) {
      onChange(selected.filter((v) => v !== value));
    } else {
      onChange([...selected, value]);
    }
  };

  const label =
    selected.length === 0
      ? allLabel
      : selected.length === 1
        ? (normalized.find((o) => o.value === selected[0])?.label ?? selected[0])
        : factoryProductionText("factory-production.selected3", { selected: selected.length });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* The clear control sits over the trigger rather than inside it: a button may not contain another. */}
      <div className={cn("relative inline-flex", className)}>
        <PopoverTrigger asChild>
          <button
            type="button"
            data-testid={testId}
            className={cn(
              "inline-flex w-full items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 text-sm shadow-xs hover:bg-accent transition-colors min-w-[140px]",
              selected.length > 0 && "border-primary/50"
            )}
          >
            <span className="truncate">{label}</span>
            <div className="flex items-center gap-1 shrink-0">
              {/* Keeps room for the clear button laid over this spot. */}
              {selected.length > 0 && <span aria-hidden="true" className="h-4 w-4" />}
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
          </button>
        </PopoverTrigger>
        {selected.length > 0 && <Clear2Section placeholder={placeholder} onChange={onChange} />}
      </div>
      <PopoverContent className={cn("w-52 p-0", contentClassName)} align="start" aria-label={placeholder}>
        <Command>
          <CommandInput
            placeholder={t("factory-production.search2", { placeholder: String(placeholder.toLowerCase()) })}
          />
          <CommandList>
            <CommandEmpty>{t("factory-production.noResults")}</CommandEmpty>
            <CommandGroup>
              {normalized.map((opt) => {
                const checked = selected.includes(opt.value);
                return (
                  <CommandItem
                    key={opt.value}
                    value={opt.label}
                    onSelect={() => toggle(opt.value)}
                    className="flex items-center gap-2 cursor-pointer"
                  >
                    <div
                      className={cn(
                        "flex h-4 w-4 items-center justify-center rounded-sm border shrink-0",
                        checked ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40"
                      )}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </div>
                    <span className="truncate">{opt.label}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function Clear2Section({ placeholder, onChange }: { placeholder: string; onChange: (next: string[]) => void }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <button
      type="button"
      aria-label={t("factory-production.clear2", { placeholder: String(placeholder.toLowerCase()) })}
      className="absolute end-[30px] top-1/2 -translate-y-1/2 rounded-full hover:bg-muted p-0.5"
      onClick={() => onChange([])}
    >
      <X className="h-3 w-3 text-muted-foreground" />
    </button>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────
