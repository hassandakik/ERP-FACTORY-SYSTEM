import { useId, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { ListFilter, MoreHorizontal, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { translateApplicationText } from "@/i18n/applicationTranslations";
import { panelsCatalog } from "@/i18n/catalog/panels";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cn } from "@/lib/utils";

interface PhoneFoldProps {
  icon: LucideIcon;
  label: string;
  size?: "default" | "sm";
  testId: string;
  children: ReactNode;
}

/**
 * One phone button that opens the controls after it. From `sm` up the button is gone and the
 * controls lay out as direct children of the row they are in, as if this were not here. A dot on
 * the button says a column filter or sort is active while the controls are folded.
 */
function PhoneFold({ icon: Icon, label, size, testId, children }: PhoneFoldProps) {
  const [open, setOpen] = useState(false);
  const { t } = useModuleTranslation(panelsCatalog);
  const id = useId();
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={size}
        className="gap-2 sm:hidden phone-land:inline-flex print:hidden [&:has(+div_[data-column-filtered])>[data-dot]]:block"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((shown) => !shown)}
        data-testid={testId}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
        {label}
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

/** Column filters behind one button on phones, instead of a row of buttons above the list. */
export function PhoneFilterMenus({ children }: { children: ReactNode }) {
  const { t } = useModuleTranslation(panelsCatalog);
  return (
    <PhoneFold icon={ListFilter} label={t("panels.columnFilters")} size="sm" testId="button-phone-filters">
      {children}
    </PhoneFold>
  );
}

/** Second-rank toolbar actions (columns, export, print) behind More on phones. */
export function PhoneMoreActions({ children }: { children: ReactNode }) {
  const language = useApplicationLanguageCode();
  return (
    <PhoneFold
      icon={MoreHorizontal}
      label={translateApplicationText("mobileNav.more", language)}
      testId="button-phone-more-actions"
    >
      {children}
    </PhoneFold>
  );
}

interface LoadedMenus<Field extends string> {
  fields: readonly Field[];
  render: (field: Field, surface: "mobile") => ReactNode;
}

/** All column filters of a loaded table behind one phone button, for rows that hold more than filters. */
export function PhoneTableFilters<Field extends string>({ menus }: { menus: LoadedMenus<Field> }) {
  return (
    <PhoneFilterMenus>
      {menus.fields.map((field) => (
        <span key={field}>{menus.render(field, "mobile")}</span>
      ))}
    </PhoneFilterMenus>
  );
}

interface PhoneFilterRowProps<Field extends string> extends ComponentPropsWithoutRef<"div"> {
  /** Loaded-table menus to list, when the row shows all of their phone filters. */
  menus?: LoadedMenus<Field>;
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
