import * as React from "react";

import { cn } from "@/lib/utils";
import { PageActions } from "@/components/ui/page-shell";

export function WorkspaceActions({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <PageActions layout="responsive" className={className} {...props} />;
}

export function FormActionBar({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-10 -mx-1 flex flex-col-reverse gap-2 border-t bg-background/95 px-1 py-3 backdrop-blur-sm supports-backdrop-filter:bg-background/80 min-[360px]:grid min-[360px]:grid-cols-2 sm:flex sm:flex-row sm:justify-end",
        "*:min-w-0 *:w-full sm:*:w-auto [&_button]:w-full sm:[&_button]:w-auto",
        className
      )}
      {...props}
    />
  );
}
