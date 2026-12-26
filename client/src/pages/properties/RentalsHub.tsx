import type { ReactNode } from "react";
import { useLocation } from "wouter";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { RentalModule } from "@/pages/properties/config/rentalModulePolicy";
import {
  RENTAL_SECTIONS,
  RENTAL_SECTION_DEFINITIONS,
  rentalSectionHref,
  type RentalSection,
} from "@/pages/properties/config/rentalSections";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertiesCatalog } from "@/i18n/catalog/properties";

type RentalsHubProps = {
  module: RentalModule;
  value: RentalSection;
  /** Sections this user may open; the active one is always shown. */
  sections?: readonly RentalSection[];
  onValueChange: (section: RentalSection) => void;
  /** Extra hub-level links shown at the end of the tab row. */
  tools?: ReactNode;
  children: ReactNode;
};

/**
 * The one Rentals hub frame for Properties, ERP and Factory: pill tabs for
 * Warehouses / Shops / Payments above the active section, which draws its own
 * PageHeader. The tab row is hidden when only one section is open to the user.
 */
export function RentalsHub({ module, value, sections, onValueChange, tools, children }: RentalsHubProps) {
  const { t } = useModuleTranslation(propertiesCatalog);
  const prefix = module.toLowerCase();
  const available: readonly RentalSection[] = RENTAL_SECTIONS;
  const visible = available.filter((section) => section === value || (sections ?? available).includes(section));
  const showTabs = visible.length > 1;
  return (
    <Tabs
      value={value}
      onValueChange={(next) => onValueChange(next as RentalSection)}
      className="space-y-4"
      data-testid={`${prefix}-rentals-hub`}
    >
      {(showTabs || tools) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {showTabs ? (
            <TabsList
              className="min-w-0 overflow-x-auto overscroll-x-contain sm:w-auto"
              aria-label={t("properties.rentalSections")}
            >
              {visible.map((section) => {
                const { label, icon: Icon } = RENTAL_SECTION_DEFINITIONS[section];
                return (
                  <TabsTrigger key={section} value={section} data-testid={`tab-${prefix}-rentals-${section}`}>
                    <Icon className="me-2 h-4 w-4" aria-hidden="true" />
                    {label}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          ) : (
            <span />
          )}
          {tools}
        </div>
      )}
      <TabsContent value={value} className="mt-0">
        {children}
      </TabsContent>
    </Tabs>
  );
}

/**
 * ERP and Factory: each section keeps its own route, so a tab click moves to
 * that route (and its existing route guard) instead of writing `?tab=`.
 */
export function RoutedRentalsHub({
  module,
  section,
  sections,
  children,
}: {
  module: Exclude<RentalModule, "PROPERTIES">;
  section: RentalSection;
  sections?: readonly RentalSection[];
  children: ReactNode;
}) {
  const [, navigate] = useLocation();
  return (
    <RentalsHub
      module={module}
      value={section}
      sections={sections}
      onValueChange={(next) => {
        if (next !== section) navigate(rentalSectionHref(module, next));
      }}
    >
      {children}
    </RentalsHub>
  );
}
