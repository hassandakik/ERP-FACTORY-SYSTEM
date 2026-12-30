/** Shared layout classes of the Factory Overview's Production tab. */

/** Figures side by side in one surface, with a thin line between them at any number of columns. */
export const FIGURE_GRID_CLASS = "-ms-px -mt-px grid";
export const FIGURE_CELL_CLASS = "min-w-0 border-s border-t border-border/60";

export const FIGURE_LABEL_CLASS = "text-sm text-muted-foreground";
export const SECTION_TRIGGER_CLASS =
  "flex items-center gap-2 rounded-md text-base font-semibold focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring [&[data-state=closed]>svg]:-rotate-90";

/** One of the production charts, drawn as a column of the shared charts surface. */
export const CHART_PANEL_CLASS =
  "rounded-none border-0 border-s border-t border-border/60 bg-transparent p-5 shadow-none sm:p-5";
export const CHART_TITLE_CLASS = "mb-4 text-sm font-medium text-muted-foreground";
