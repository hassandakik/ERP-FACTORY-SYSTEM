import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * A bar pinned to the bottom of the phone screen (cart totals, selection actions, scan summaries).
 *
 * - Sits above the shell's phone bottom navigation (`--mobile-bottom-nav-height`, published by
 *   useBottomNavHeight), so the navigation stays reachable.
 * - Pads for the home indicator when no bottom navigation is showing; the navigation already
 *   pads for it when it is.
 * - One z-index (z-30): above page content, below dialogs, sheets and toasts.
 *
 * Pages reserve room for the bar with `pb-28` (or similar) on their content so the last rows are
 * not hidden underneath it.
 */
/** The bar's classes, for an existing element that cannot become a PhoneActionBar. Pair with
 * `data-phone-action-bar="true"`. */
export const phoneActionBarClasses =
  "no-print fixed inset-x-0 bottom-[var(--mobile-bottom-nav-height,0px)] z-30 border-t bg-background/95 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur-sm supports-backdrop-filter:bg-background/90 [html[data-mobile-bottom-nav]_&]:pb-3";

export const PhoneActionBar = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} data-phone-action-bar="true" className={cn(phoneActionBarClasses, className)} {...props} />
  )
);
PhoneActionBar.displayName = "PhoneActionBar";
