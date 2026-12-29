/** The page heading without its side bar and rule, and Export as the one filled button (beside the title on phones). */
export const PAGE_CLASS = [
  "[&_[data-testid=page-header]]:border-b-0 [&_[data-testid=page-header]]:pb-0",
  "max-sm:[&_[data-testid=page-header]]:flex max-sm:[&_[data-testid=page-header]]:items-center",
  "max-sm:[&_[data-testid=page-header-actions]]:flex-none",
  "[&_[data-testid=page-header]>div:has([data-testid=text-page-title])]:flex-1",
  "[&_[data-testid=page-header]>div:has([data-testid=text-page-title])]:border-s-0",
  "[&_[data-testid=page-header]>div:has([data-testid=text-page-title])]:ps-0",
  "[&_[data-testid=button-export-dropdown]]:rounded-full [&_[data-testid=button-export-dropdown]]:border-transparent",
  "[&_[data-testid=button-export-dropdown]]:bg-primary [&_[data-testid=button-export-dropdown]]:text-primary-foreground",
].join(" ");

/** Soft controls at any size. A switched-on filter keeps its own filled colour, so its label stays readable. */
const SOFT_CONTROLS = [
  "[&_:is(button,input,summary)]:rounded-full [&_:is(button,input,summary)]:border-transparent",
  "[&_:is(button,input,summary):not(.bg-primary)]:bg-foreground/5 [&_:is(button,summary)]:shadow-none",
  "[&_:is(button,summary):not(.bg-primary):hover]:bg-foreground/10",
  // The search field's own clear button sits inside the field.
  "[&_input~button]:bg-transparent! [&_input~button]:px-0!",
].join(" ");

/** Compact filter controls for tablet and desktop. */
export const TOOLBAR_CLASS = [
  SOFT_CONTROLS,
  "[&_:is(button,input)]:h-9 [&_:is(button,input)]:min-h-9 [&_:is(button,input,summary)]:text-[0.8125rem]",
  "[&_button]:px-3 [&_button[data-testid$=-day]]:px-0 [&_[role=combobox]]:w-auto [&_[role=combobox]]:gap-1.5",
].join(" ");

/** The same controls on phones, at touch size. */
export const PHONE_BAR_CLASS = SOFT_CONTROLS;

/** Phone filter sheet: every filter reads from the start edge, with its arrow at the end. */
export const PHONE_SHEET_CLASS = [
  SOFT_CONTROLS,
  "[&_button]:justify-start [&_button]:px-4 [&_button]:font-normal [&_button>.lucide-chevron-down]:ms-auto",
].join(" ");

/** A roomier table without spreadsheet gridlines (phones keep their cards). */
export const TABLE_CLASS = [
  "overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border/60",
  "max-sm:overflow-visible max-sm:bg-transparent max-sm:shadow-none max-sm:ring-0",
  "sm:[&_:is(div,table):not(td_*)]:m-0! sm:[&_:is(div,table):not(td_*)]:rounded-none! sm:[&_:is(div,table):not(td_*)]:border-0!",
  "sm:[&_:is(div,table):not(td_*)]:px-0! sm:[&_:is(div,table):not(td_*)]:shadow-none! sm:[&_div]:[scrollbar-gutter:auto]!",
  // The heading stays opaque because rows scroll under it.
  "sm:[&_thead]:bg-card! sm:[&_tr:not([data-state=selected])]:bg-transparent! sm:[&_tr[data-state=selected]]:bg-primary/10!",
  "sm:[&_:is(th,td)]:border-x-0! sm:[&_:is(th,td)]:border-t-0! sm:[&_:is(th,td)]:border-b! sm:[&_:is(th,td)]:border-border/60!",
  "sm:[&_:is(th,td)]:bg-transparent! sm:[&_:is(th,td)]:py-3! sm:[&_:is(th,td)]:tabular-nums",
  "sm:[&_:is(th,td):first-child]:ps-6! sm:[&_tbody_tr:hover_td]:bg-primary/5!",
  "sm:[&_th]:font-medium! sm:[&_th]:normal-case! sm:[&_th]:tracking-normal! sm:[&_th]:text-muted-foreground!",
  "sm:[&_tr:last-child_td]:border-b-0! sm:[&_tr:last-child_td]:font-semibold",
].join(" ");
