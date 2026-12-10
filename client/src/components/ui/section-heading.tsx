import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Title of a section or tab inside a page (settings tabs, dashboards inside a workspace).
 * One type scale and one icon colour everywhere; page titles use PageHeader instead.
 */
export const SectionHeading = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h2
      ref={ref}
      className={cn(
        "flex min-w-0 items-center gap-2 text-xl font-semibold tracking-tight text-foreground sm:text-2xl",
        "[&>svg]:h-5 [&>svg]:w-5 [&>svg]:shrink-0 [&>svg]:text-primary sm:[&>svg]:h-6 sm:[&>svg]:w-6",
        className
      )}
      {...props}
    />
  )
);
SectionHeading.displayName = "SectionHeading";
