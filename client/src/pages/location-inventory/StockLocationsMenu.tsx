import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
} from "@/components/ui/dropdown-menu";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { locationInventoryCatalog } from "@/i18n/catalog/location-inventory";
import { formatCount } from "@/lib/format/numbers";

interface Props {
  value: string[];
  options: { name: string }[];
  onChange: (names: string[]) => void;
}

export function StockLocationsMenu({ value, options, onChange }: Props) {
  const { t } = useModuleTranslation(locationInventoryCatalog);
  const all = t("location-inventory.allLocations");
  const label =
    value.length > 1 ? `${formatCount(value.length)} ${t("location-inventory.locations")}` : value[0] || all;
  const names = Array.from(new Set(options.map((option) => option.name)));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="w-full sm:w-48 justify-between font-normal"
          title={value.join(", ") || all}
          data-testid="select-all-stock-location"
        >
          <span className="truncate">{label}</span>
          <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="min-w-48 max-h-72 overflow-y-auto"
        aria-label={t("location-inventory.location")}
      >
        <DropdownMenuCheckboxItem checked={!value.length} onCheckedChange={() => onChange([])}>
          {all}
        </DropdownMenuCheckboxItem>
        {names.map((name) => (
          <DropdownMenuCheckboxItem
            key={name}
            checked={value.includes(name)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) => onChange(checked ? [...value, name] : value.filter((item) => item !== name))}
          >
            {name}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
