import { type SetStateAction, type Dispatch, useId, useRef, useState, type KeyboardEvent } from "react";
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
  brands,
  value,
  canCreate,
  pending,
  selectBrand,
  createBrand,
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
  const { options, choices } = matchingChoices(brands, typed, canCreate);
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
    // A failed save is reported by the mutation; the typed name stays for a retry.
    await createBrand(typed).then(close, () => undefined);
    creating.current = false;
  };

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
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
  };

  return (
    <div className="space-y-2">
      <Label>{t("retail.retailProductBrandPicker.brand")}</Label>
      <Popover
        open={open}
        onOpenChange={(next) => {
          if (next) setOpen(true);
          else close();
        }}
      >
        <BrandTrigger
          open={open}
          pending={pending}
          name={options.find((brand) => brand.id === value)?.name ?? NO_BRAND}
        />
        <PopoverContent
          aria-label={t("retail.retailProductBrandPicker.chooseABrand")}
          className="w-(--radix-popover-trigger-width) p-2"
          align="start"
        >
          <BrandSearchInput
            canCreate={canCreate}
            listId={listId}
            active={active}
            pending={pending}
            search={search}
            setSearch={setSearch}
            setHighlighted={setHighlighted}
            onSearchKey={onSearchKey}
          />
          <BrandOptionList choices={choices} index={index} listId={listId} select={select} />
          {!choices.length && (
            <p className="px-2 py-2 text-sm text-muted-foreground">
              {t("retail.retailProductBrandPicker.noMatchingBrand")}
            </p>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

function BrandSearchInput({
  canCreate,
  listId,
  active,
  pending,
  search,
  setSearch,
  setHighlighted,
  onSearchKey,
}: {
  canCreate: boolean;
  listId: string;
  active: Choice;
  pending: boolean;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  setHighlighted: Dispatch<SetStateAction<number>>;
  onSearchKey: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <Input
      aria-label={t("retail.retailProductBrandPicker.searchBrands")}
      placeholder={canCreate ? t("retail.searchOrTypeA") : t("retail.searchBrands")}
      role="combobox"
      aria-expanded="true"
      aria-autocomplete="list"
      aria-controls={listId}
      aria-activedescendant={active ? `${listId}-${active.key}` : undefined}
      autoComplete="off"
      readOnly={pending}
      value={search}
      maxLength={120}
      onChange={(event) => {
        setSearch(event.target.value);
        setHighlighted(0);
      }}
      onKeyDown={onSearchKey}
    />
  );
}

function BrandOptionList({
  choices,
  index,
  listId,
  select,
}: {
  choices: Choice[];
  index: number;
  listId: string;
  select: (choice: Choice) => Promise<void>;
}) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <div
      id={listId}
      role="listbox"
      aria-label={t("retail.retailProductBrandPicker.brandOptions")}
      className="mt-1 max-h-64 overflow-y-auto"
    >
      {choices.map((choice, i) => (
        <div
          id={`${listId}-${choice.key}`}
          role="option"
          aria-selected={i === index}
          key={choice.key}
          className={cn(
            "cursor-pointer rounded-sm px-2 py-2 text-sm hover:bg-accent hover:text-accent-foreground",
            i === index && "bg-accent text-accent-foreground"
          )}
          onMouseDown={(event) => event.preventDefault()}
          {...activationProps(
            () => {
              void select(choice);
            },
            { role: null }
          )}
        >
          {choice.name}
        </div>
      ))}
    </div>
  );
}

function BrandTrigger({ open, pending, name }: { open: boolean; pending?: boolean; name: string }) {
  const { t } = useModuleTranslation(retailCatalog);
  return (
    <PopoverTrigger asChild>
      <Button
        type="button"
        variant="outline"
        role="combobox"
        aria-label={t("retail.retailProductBrandPicker.brand")}
        aria-expanded={open}
        disabled={pending}
        className="h-10 w-full justify-between font-normal"
      >
        {name}
        <ChevronsUpDown className="ms-2 h-4 w-4 shrink-0 opacity-50" />
      </Button>
    </PopoverTrigger>
  );
}

/** The brands that match the typed text: an exact match first, or an offer to create the typed name. */
function matchingChoices(brands: Brand[], typed: string, canCreate: boolean) {
  const needle = normalize(typed);
  const options: Choice[] = [
    { key: "none", id: "", name: NO_BRAND },
    ...brands
      .filter((brand) => !brand.isNoBrand)
      .map((brand) => ({ key: String(brand.id), name: brand.name, id: brand.id })),
  ];
  const matches = options.filter((brand) => normalize(brand.name).includes(needle));
  const exact = matches.find((brand) => normalize(brand.name) === needle);
  const choices = exact ? [exact, ...matches.filter((brand) => brand !== exact)] : matches;
  if (canCreate && typed && !exact) choices.unshift({ key: "new", name: `Create “${typed}”`, id: "", create: true });
  return { options, choices };
}
