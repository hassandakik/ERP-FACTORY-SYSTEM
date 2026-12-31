import { useId, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { translateApplicationText } from "@/i18n/applicationTranslations";
import { panelsCatalog } from "@/i18n/catalog/panels";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cn } from "@/lib/utils";

/**
 * Column filters on a phone: one Filters button that opens them, instead of a row of buttons above
 * the list. A dot on the button says a filter or sort is active while they are folded. From `sm` up
 * the button is gone and the filters lay out as direct children of the row, as before.
 */
export function PhoneFilterMenus({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const language = useApplicationLanguageCode();
  const { t } = useModuleTranslation(panelsCatalog);
  const id = useId();
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-2 sm:hidden phone-land:inline-flex print:hidden [&:has(+div_[data-column-filtered])>[data-dot]]:block"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((shown) => !shown)}
        data-testid="button-phone-filters"
      >
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        {translateApplicationText("mobileFilters.open", language)}
        <span data-dot="" className="hidden h-2 w-2 rounded-full bg-primary">
          <span className="sr-only">{t("panels.columnFiltered")}</span>
        </span>
      </Button>
      <div id={id} className={open ? "contents" : "hidden sm:contents phone-land:hidden"}>
        {children}
      </div>
    </>
  );
}

interface PhoneFilterRowProps<Field extends string> extends ComponentPropsWithoutRef<"div"> {
  /** Loaded-table menus to list, when the row shows all of their phone filters. */
  menus?: { fields: readonly Field[]; render: (field: Field, surface: "mobile") => ReactNode };
}

/** A wrapping row that holds only column filters. */
export function PhoneFilterRow<Field extends string>({
  className,
  menus,
  children,
  ...props
}: PhoneFilterRowProps<Field>) {
  return (
    <div className={cn("flex flex-wrap gap-1", className)} {...props}>
      <PhoneFilterMenus>
        {menus?.fields.map((field) => menus.render(field, "mobile"))}
        {children}
      </PhoneFilterMenus>
    </div>
  );
}
