import * as React from "react";

import { cn } from "@/lib/utils";

import "@/styles/ui-toggle-group.css";

/*
 * The shared segmented toggle: a small set of mutually exclusive choices (view mode, period,
 * unit, sort order). It matches the tab bar: a muted track with the chosen option in solid blue.
 * Use tabs for navigation between sections and this for switching how one section is shown.
 * Pages do not restyle it.
 */

type ToggleGroupProps = React.HTMLAttributes<HTMLDivElement> & {
  /** Stretch to the full width with equal options (the default on phones). */
  fill?: boolean;
};

const ToggleGroup = React.forwardRef<HTMLDivElement, ToggleGroupProps>(({ className, fill, ...props }, ref) => (
  <div
    ref={ref}
    role="group"
    data-fill={fill ? "true" : undefined}
    className={cn("ui-toggle-group", className)}
    {...props}
  />
));
ToggleGroup.displayName = "ToggleGroup";

type ToggleGroupItemProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-pressed"> & {
  pressed: boolean;
};

const ToggleGroupItem = React.forwardRef<HTMLButtonElement, ToggleGroupItemProps>(
  ({ className, pressed, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={pressed}
      data-state={pressed ? "on" : "off"}
      className={cn(
        "ui-toggle-item focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40",
        className
      )}
      {...props}
    />
  )
);
ToggleGroupItem.displayName = "ToggleGroupItem";

export { ToggleGroup, ToggleGroupItem };
