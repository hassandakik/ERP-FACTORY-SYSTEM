/** The page heading without its side bar and rule, and Export as the one filled button. */
export const PAGE_CLASS = [
  "[&_[data-testid=page-header]]:border-b-0 [&_[data-testid=page-header]]:pb-0",
  "[&_[data-testid=page-header]>div:has([data-testid=text-page-title])]:border-s-0",
  "[&_[data-testid=page-header]>div:has([data-testid=text-page-title])]:ps-0",
  "sm:[&_[data-testid=button-export-dropdown]]:rounded-full sm:[&_[data-testid=button-export-dropdown]]:border-transparent",
  "sm:[&_[data-testid=button-export-dropdown]]:bg-primary sm:[&_[data-testid=button-export-dropdown]]:text-primary-foreground",
].join(" ");

/** Soft, rounded filter controls. */
export const TOOLBAR_CLASS = [
  "[&_:is(button,input)]:h-9 [&_:is(button,input)]:min-h-9 [&_:is(button,input)]:rounded-full",
  "[&_:is(button,input)]:border-transparent [&_:is(button,input)]:bg-foreground/5 [&_:is(button,input)]:text-[0.8125rem]",
  "[&_button]:px-3 [&_button]:shadow-none [&_button:hover]:bg-foreground/10",
].join(" ");

/** A roomier table without spreadsheet gridlines (phones keep their cards). */
export const TABLE_CLASS = [
  "overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-border/60",
  "max-sm:overflow-visible max-sm:bg-transparent max-sm:shadow-none max-sm:ring-0",
  "sm:[&_:is(div,table)]:m-0! sm:[&_:is(div,table)]:rounded-none! sm:[&_:is(div,table)]:border-0!",
  "sm:[&_:is(div,table)]:px-0! sm:[&_:is(div,table)]:shadow-none! sm:[&_tr]:bg-transparent!",
  "sm:[&_:is(th,td)]:border-x-0! sm:[&_:is(th,td)]:border-t-0! sm:[&_:is(th,td)]:border-b! sm:[&_:is(th,td)]:border-border/60!",
  "sm:[&_:is(th,td)]:bg-transparent! sm:[&_:is(th,td)]:py-3! sm:[&_:is(th,td)]:tabular-nums",
  "sm:[&_:is(th,td):first-child]:ps-6! sm:[&_tbody_tr:hover_td]:bg-primary/5!",
  "sm:[&_th]:font-medium! sm:[&_th]:normal-case! sm:[&_th]:tracking-normal! sm:[&_th]:text-muted-foreground!",
  "sm:[&_tr:last-child_td]:border-b-0! sm:[&_tr:last-child_td]:font-semibold",
].join(" ");
