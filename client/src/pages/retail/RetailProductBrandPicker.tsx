import { useId, useRef, useState } from "react";
import { ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { activationProps } from "@/lib/keyboardActivation";
import { NO_BRAND, type Brand } from "./retailInventoryTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
type Choice = { key: string; name: string; id: number | ""; create?: true };

export function RetailProductBrandPicker({
  brands, value, canCreate, pending, selectBrand, createBrand,
}: {
  brands: Brand[];
  value: number | "";
  canCreate: boolean;
  pending: boolean;
  selectBrand: (id: number | "") => void;
  createBrand: (name: string) => Promise<Brand>;
}) {
const { t } = useModuleTranslation(retailCatalog);

  const listId = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [highlighted, setHighlighted] = useState(0);
  const creating = useRef(false);
  const typed = search.trim();
  const needle = normalize(typed);
  const options: Choice[] = [
    { key: "none", id: "", name: NO_BRAND },
    ...brands.filter((brand) => !brand.isNoBrand)
      .map((brand) => ({ key: String(brand.id), name: brand.name, id: brand.id })),
  ];
  const matches = options.filter((brand) => normalize(brand.name).includes(needle));
  const exact = matches.find((brand) => normalize(brand.name) === needle);
  const choices = exact ? [exact, ...matches.filter((brand) => brand !== exact)] : matches;
  if (canCreate && typed && !exact) choices.unshift({ key: "new", name: `Create “${typed}”`, id: "", create: true });
  const index = Math.min(highlighted, choices.length - 1);
  const active = choices[index];
  const close = () => {
    setOpen(false);
    setSearch("");
    setHighlighted(0);
  };
  const select = async (choice: Choice) => {
    if (creating.current) return;
    if (!choice.create) {
      selectBrand(choice.id);
      close();
      return;
    }
    creating.current = true;
    try {
      await createBrand(typed);
      close();
    } catch {
      // The mutation reports the error without discarding the typed name.
    } finally {
      creating.current = false;
    }
  };

  return (
    <div className="space-y-2">
      <Label>{t("retail.retailProductBrandPicker.brand")}</Label>
      <Popover open={open} onOpenChange={(next) => { if (next) setOpen(true); else close(); }}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" role="combobox" aria-label={t("retail.retailProductBrandPicker.brand")}
            aria-expanded={open} disabled={pending} className="h-10 w-full justify-between font-normal">
            {options.find((brand) => brand.id === value)?.name ?? NO_BRAND}
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent aria-label={t("retail.retailProductBrandPicker.chooseABrand")} className="w-(--radix-popover-trigger-width) p-2" align="start">
          <Input aria-label={t("retail.retailProductBrandPicker.searchBrands")} placeholder={canCreate ? "Search or type a new brand…" : "Search brands…"}
            role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls={listId}
            aria-activedescendant={active ? `${listId}-${active.key}` : undefined}
            autoComplete="off" readOnly={pending} value={search} maxLength={120}
            onChange={(event) => { setSearch(event.target.value); setHighlighted(0); }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter") {
                event.preventDefault();
                if (active) void select(active);
              } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && choices.length) {
                event.preventDefault();
                const next = (index + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
                setHighlighted(next);
                document.getElementById(`${listId}-${choices[next].key}`)?.scrollIntoView?.({ block: "nearest" });
              }
            }} />
          <div id={listId} role="listbox" aria-label={t("retail.retailProductBrandPicker.brandOptions")} className="mt-1 max-h-64 overflow-y-auto">
            {choices.map((choice, i) => (
              <div id={`${listId}-${choice.key}`} role="option" aria-selected={i === index} key={choice.key}
                className={cn("cursor-pointer rounded-sm px-2 py-2 text-sm hover:bg-accent hover:text-accent-foreground",
                  i === index && "bg-accent text-accent-foreground")}
                onMouseDown={(event) => event.preventDefault()} {...activationProps(() => { void select(choice); }, { role: null })}>
                {choice.name}
              </div>
            ))}
          </div>
          {!choices.length && <p className="px-2 py-2 text-sm text-muted-foreground">{t("retail.retailProductBrandPicker.noMatchingBrand")}</p>}
        </PopoverContent>
      </Popover>
    </div>
  );
}
