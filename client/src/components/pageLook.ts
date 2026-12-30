/** Shared look of the redesigned pages (Sales Report, Dashboard). */

/** The page heading without its side bar and rule, with its action beside the title on phones too. */
export const PLAIN_HEADER_CLASS = [
  "[&_[data-testid=page-header]]:border-b-0 [&_[data-testid=page-header]]:pb-0",
  "max-sm:[&_[data-testid=page-header]]:flex max-sm:[&_[data-testid=page-header]]:items-center",
  "max-sm:[&_[data-testid=page-header-actions]]:flex-none",
  "[&_[data-testid=page-header]>div:has([data-testid=text-page-title])]:flex-1",
  "[&_[data-testid=page-header]>div:has([data-testid=text-page-title])]:border-s-0",
  "[&_[data-testid=page-header]>div:has([data-testid=text-page-title])]:ps-0",
].join(" ");

/** A quiet raised surface for one group of figures. */
export const SURFACE_CLASS =
  "overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_rgb(15_23_42/0.06),0_12px_32px_-16px_rgb(15_23_42/0.18)] ring-1 ring-border/60";
