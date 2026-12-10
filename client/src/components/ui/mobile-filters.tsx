/**
 * Shell-agnostic names for the phone filter bar and sheet. The component has no shell-specific
 * behaviour, so ERP, Properties, Factory, POS and Retail pages all use it; new code should import
 * from here. `erp-mobile-filters.tsx` keeps the original names for existing pages.
 */
export {
  ErpMobileFilters as MobileFilters,
  ErpFilterSheet as MobileFilterSheet,
  type ErpMobileFiltersProps as MobileFiltersProps,
  type ErpFilterSheetProps as MobileFilterSheetProps,
  type ErpFilterLayout as MobileFilterLayout,
} from "./erp-mobile-filters";
