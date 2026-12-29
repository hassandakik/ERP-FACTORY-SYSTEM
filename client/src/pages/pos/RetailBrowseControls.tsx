import { ChevronLeft, ChevronRight, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetClose } from "@/components/ui/sheet";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";
import { posCatalog } from "@/i18n/catalog/pos";
import { fields, type Browse } from "./useRetailBrowse";

function options(values?: (string | null)[] | null) {
  return values?.filter((s): s is string => !!s) ?? [];
}
export function BrowseFilters({ browse }: { browse: Browse }) {
  const { t } = useModuleTranslation(retailCatalog);
  const { filters, facets, change } = browse;
  const count = Object.values(filters).filter(Boolean).length;
  const title = t("retail.retailInventoryFilters.filters");
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button
          variant="outline"
          className="h-11 gap-2 rounded-xl"
          title={title + " (Alt+I)"}
          aria-keyshortcuts="Alt+i"
          data-retail-filters
        >
          <SlidersHorizontal className="size-4" />
          <span className="max-sm:sr-only">{title}</span>
          {count > 0 && <span>{count}</span>}
        </Button>
      </SheetTrigger>
      <SheetContent className="overflow-y-auto sm:max-w-sm">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="grid gap-5 p-4">
          {fields.map((key) => (
            <label key={key} className="grid gap-2 text-sm">
              {t(`retail.${key}`)}
              <select
                className="h-11 min-w-0 rounded-lg border bg-card px-2"
                value={filters[key] ?? ""}
                onChange={(e) => change({ ...filters, [key]: e.target.value })}
              >
                <option value="">{t("retail.retailSackLocationFilters.all")}</option>
                {options(facets[key]).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => change({})}>
              {t("retail.retailInventoryFilters.clearAll")}
            </Button>
            <SheetClose asChild>
              <Button className="flex-1">{t("retail.retailSackOffloadDialog.done")}</Button>
            </SheetClose>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
export function BrowseCategories({ browse }: { browse: Browse }) {
  const { t } = useModuleTranslation(retailCatalog);
  const { filters, facets, change } = browse;
  return (
    <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
      {["", ...options(facets.category)].map((value) => (
        <Button
          size="sm"
          className="shrink-0 rounded-lg px-4"
          key={value}
          aria-pressed={(filters.category ?? "") === value}
          variant={(filters.category ?? "") === value ? "default" : "outline"}
          onClick={() => change({ ...filters, category: value })}
        >
          {value || t("retail.retailSackLocationFilters.all")}
        </Button>
      ))}
    </div>
  );
}
export function BrowsePages({ browse }: { browse: Browse }) {
  const { t } = useModuleTranslation(posCatalog);
  if (!browse.page && !browse.more) return null;
  return (
    <div className="flex items-center justify-center gap-3 border-t py-1">
      <Button
        variant="ghost"
        size="icon"
        aria-label={t("pos.browsePrevious")}
        disabled={!browse.page || browse.busy}
        onClick={() => browse.go(browse.page - 1)}
      >
        <ChevronLeft />
      </Button>
      {browse.page + 1}
      <Button
        variant="ghost"
        size="icon"
        aria-label={t("pos.browseNext")}
        disabled={!browse.more || browse.busy}
        onClick={() => browse.go(browse.page + 1)}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}
