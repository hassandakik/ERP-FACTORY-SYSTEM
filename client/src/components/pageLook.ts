/** Shared look of the redesigned pages (Sales Report, Dashboard). */

/** The page heading without its side bar and rule. Its actions wrap below the title on phones. */
export const QUIET_HEADER_CLASS = [
  "[&_[data-testid=page-header]]:border-b-0 [&_[data-testid=page-header]]:pb-0",
  "[&_[data-testid=page-header]>div:has([data-testid=text-page-title])]:flex-1",
  "[&_[data-testid=page-header]>div:has([data-testid=text-page-title])]:border-s-0",
  "[&_[data-testid=page-header]>div:has([data-testid=text-page-title])]:ps-0",
].join(" ");

/** The quiet heading with its single action beside the title on phones too. */
export const PLAIN_HEADER_CLASS = [
  QUIET_HEADER_CLASS,
  "max-sm:[&_[data-testid=page-header]]:flex max-sm:[&_[data-testid=page-header]]:items-center",
  "max-sm:[&_[data-testid=page-header-actions]]:flex-none",
].join(" ");

/** Lets a scrolling table meet the edges of its box, without the room kept for a scrollbar on both sides. */
export const FLUSH_SCROLL_CLASS = "[scrollbar-gutter:auto]!";

/** A quiet raised surface for one group of figures. Tables inside it run edge to edge. */
export const SURFACE_CLASS = [
  "overflow-hidden rounded-2xl bg-card shadow-[0_1px_2px_rgb(15_23_42/0.06),0_12px_32px_-16px_rgb(15_23_42/0.18)]",
  "ring-1 ring-border/60 [&_.overflow-x-auto]:[scrollbar-gutter:auto]!",
].join(" ");

/** The solid blue heading row shared by the tables of the redesigned pages. Goes on the table or a box around it. */
export const BLUE_HEAD_CLASS = [
  "[&_thead]:bg-primary [&_thead_th]:bg-primary! [&_thead_th]:text-primary-foreground",
  "[&_thead_th]:border-primary-foreground/15 [&_thead_th]:text-xs [&_thead_th]:normal-case [&_thead_th]:tracking-normal",
  "[&_thead_th_button]:text-primary-foreground",
].join(" ");

/** Room around the "Rows" choice of an ERP list table that sits edge to edge in a surface. */
export const TABLE_OPTIONS_CLASS = "[&_[data-erp-table-options]]:px-3 [&_[data-erp-table-options]]:pt-2";
