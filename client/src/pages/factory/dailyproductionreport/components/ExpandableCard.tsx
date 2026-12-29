/**
 * ExpandableCard — extracted sub-component.
 *
 * Extracted from DailyProductionReport.tsx during the Phase 4 god-file split.
 */
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { SURFACE_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";

export function ExpandableCard({
  title,
  badge,
  children,
  testId,
}: {
  title: string;
  badge?: string;
  children: React.ReactNode;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className={SURFACE_CLASS} data-testid={testId}>
      <button
        type="button"
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-start focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        onClick={() => setOpen(!open)}
      >
        <span className="text-base font-semibold">{title}</span>
        <span className="ms-auto text-sm text-muted-foreground">{badge}</span>
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open && <div className="px-5 pb-5">{children}</div>}
    </div>
  );
}
