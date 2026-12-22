import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateJumpDialogView } from "@/components/DateJumpDialog";
import { COMPANY_WORKSPACE_TRANSITION_EVENT } from "@/lib/companyWorkspaceEvents";
import { hasUnsavedEdits } from "@/lib/escape-guards";
import { registerDateNavigation } from "@/lib/date-navigation-shortcuts";
import {
  jumpDateRange,
  stepDateRange,
  type DateDirection,
  type DateNavigationBounds,
  type DateNavigationUnit,
} from "@/lib/date-navigation";
import type { PeriodFilterValue } from "@/lib/period-filter-types";

interface DateNavigationProps {
  children: ReactNode;
  unit: DateNavigationUnit;
  onStep: (direction: DateDirection) => void;
  canStep: (direction: DateDirection) => boolean;
  onJump?: (date: string) => void;
  canJump?: (date: string) => boolean;
  active?: boolean;
  primary?: boolean;
  /** Change on company/route/tab changes to invalidate an open jump dialog. */
  scopeKey: string;
  previousTestId?: string;
  nextTestId?: string;
  previousLabel?: string;
  nextLabel?: string;
  navigationLabel?: string;
  className?: string;
  showKeyboardDefault?: boolean;
}

export function DateNavigation(props: DateNavigationProps) {
  return (
    <ScopedDateNavigation
      key={JSON.stringify([props.scopeKey, props.active ?? true, Boolean(props.onJump)])}
      {...props}
    />
  );
}

function ScopedDateNavigation({
  children,
  unit,
  onStep,
  canStep,
  onJump,
  canJump,
  active = true,
  primary = false,
  previousTestId = "button-prev-day",
  nextTestId = "button-next-day",
  previousLabel = "Previous " + unit,
  nextLabel = "Next " + unit,
  navigationLabel = "Date navigation",
  className = "",
  showKeyboardDefault = false,
}: DateNavigationProps) {
  const root = useRef<HTMLDivElement>(null);
  const [jumpOpen, setJumpOpen] = useState(false);
  const current = useRef({ onStep, canStep, onJump, canJump, active });
  current.current = { onStep, canStep, onJump, canJump, active };
  const step = useCallback((direction: DateDirection) => {
    const state = current.current;
    if (state.active && !hasUnsavedEdits() && state.canStep(direction)) state.onStep(direction);
  }, []);
  const jumpEnabled = Boolean(onJump);
  useLayoutEffect(() => {
    const close = () => setJumpOpen(false);
    window.addEventListener(COMPANY_WORKSPACE_TRANSITION_EVENT, close);
    return () => window.removeEventListener(COMPANY_WORKSPACE_TRANSITION_EVENT, close);
  }, []);
  useLayoutEffect(() => {
    if (!active || !root.current) return;
    return registerDateNavigation({
      element: root.current,
      primary,
      onStep: step,
      onOpenJump: jumpEnabled ? () => setJumpOpen(true) : undefined,
    });
  }, [active, primary, jumpEnabled, step]);
  const allowedJump = (date: string) => active && Boolean(onJump) && !hasUnsavedEdits() && (canJump?.(date) ?? true);

  return (
    <div
      ref={root}
      className={`flex min-w-0 items-center gap-1 rounded-lg focus-within:ring-2 focus-within:ring-ring/60 ${className}`}
      role="group"
      aria-label={navigationLabel}
      data-date-navigation-primary={primary && active ? "true" : undefined}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-9 w-9 shrink-0 rounded-lg"
        disabled={!active || !canStep(-1)}
        onClick={() => step(-1)}
        title={previousLabel + " (−)"}
        aria-label={previousLabel}
        data-testid={previousTestId}
      >
        <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
      </Button>
      <div className="min-w-0 flex-1">
        {children}
        {showKeyboardDefault && primary && active && (
          <span className="block text-xs text-muted-foreground">Keyboard default</span>
        )}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-9 w-9 shrink-0 rounded-lg"
        disabled={!active || !canStep(1)}
        onClick={() => step(1)}
        title={nextLabel + " (+)"}
        aria-label={nextLabel}
        data-testid={nextTestId}
      >
        <ChevronRight className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
      </Button>
      {jumpEnabled && jumpOpen && (
        <DateJumpDialogView
          open={jumpOpen}
          onOpenChange={setJumpOpen}
          canConfirm={allowedJump}
          onConfirm={(date) => {
            if (allowedJump(date)) onJump?.(date);
          }}
        />
      )}
    </div>
  );
}

interface PeriodDateNavigationProps extends Omit<DateNavigationProps, "onStep" | "canStep" | "onJump" | "canJump"> {
  value: PeriodFilterValue;
  onChange: (value: PeriodFilterValue) => void;
  bounds?: DateNavigationBounds;
  onJumpChange?: (value: PeriodFilterValue) => void;
  /** Existing day-based reports jump to a single day, even from a range. */
  jumpMode?: "range" | "day";
}

/** Controlled adapter. The parent owns filters, company context and API parameters. */
export function PeriodDateNavigation({
  value,
  onChange,
  bounds,
  onJumpChange,
  jumpMode = "range",
  ...props
}: PeriodDateNavigationProps) {
  const step = (direction: DateDirection) => stepDateRange(value, direction, props.unit, bounds);
  const jump = (date: string) =>
    jumpDateRange(jumpMode === "day" ? { fromDate: "", toDate: "", preset: "all_time" } : value, date, bounds);
  return (
    <DateNavigation
      {...props}
      canStep={(direction) => Boolean(step(direction))}
      onStep={(direction) => {
        const next = step(direction);
        if (next) onChange(next);
      }}
      canJump={(date) => Boolean(jump(date))}
      onJump={(date) => {
        const next = jump(date);
        if (next) (onJumpChange ?? onChange)(next);
      }}
    />
  );
}
