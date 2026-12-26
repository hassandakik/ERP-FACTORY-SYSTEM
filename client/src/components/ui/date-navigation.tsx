import { toIsoLocalDate } from "@/lib/format/dates";
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateJumpDialogView } from "@/components/DateJumpDialog";
import { COMPANY_WORKSPACE_TRANSITION_EVENT } from "@/lib/companyWorkspaceEvents";
import { hasUnsavedEdits } from "@/lib/escape-guards";
import { registerDateNavigation } from "@/lib/date-navigation-shortcuts";
import {
  jumpDateRange,
  browsingAnchor,
  stepDateRange,
  type DateDirection,
  type DateNavigationBounds,
  type DateNavigationUnit,
} from "@/lib/date-navigation";
import type { PeriodFilterValue } from "@/lib/period-filter-types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog, panelsText, type PanelsMessageKey } from "@/i18n/catalog/panels";

const STEP_LABELS = {
  day: { previous: "panels.previousDay", next: "panels.nextDay" },
  week: { previous: "panels.previousWeek", next: "panels.nextWeek" },
  month: { previous: "panels.previousMonth", next: "panels.nextMonth" },
  year: { previous: "panels.previousYear", next: "panels.nextYear" },
} as const satisfies Record<DateNavigationUnit, { previous: PanelsMessageKey; next: PanelsMessageKey }>;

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

function DateStepButton({
  direction,
  label,
  testId,
  disabled,
  onStep,
}: {
  direction: DateDirection;
  label: string;
  testId: string;
  disabled: boolean;
  onStep: (direction: DateDirection) => void;
}) {
  const Icon = direction === -1 ? ChevronLeft : ChevronRight;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-9 w-9 shrink-0 rounded-lg"
      disabled={disabled}
      onClick={() => onStep(direction)}
      title={label + (direction === -1 ? " (−)" : " (+)")}
      aria-label={label}
      data-testid={testId}
    >
      <Icon className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
    </Button>
  );
}

function useScopedDateKeyboard({
  onStep,
  canStep,
  onJump,
  canJump,
  active,
  primary,
}: Pick<DateNavigationProps, "onStep" | "canStep" | "onJump" | "canJump"> & { active: boolean; primary: boolean }) {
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
  return { root, step, jumpOpen, setJumpOpen, jumpEnabled };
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
  previousLabel = panelsText(STEP_LABELS[unit].previous),
  nextLabel = panelsText(STEP_LABELS[unit].next),
  navigationLabel = panelsText("panels.dateNavigation"),
  className = "",
  showKeyboardDefault = false,
}: DateNavigationProps) {
  // Subscribes so the default texts above follow the language.
  useModuleTranslation(panelsCatalog);
  const { t } = useModuleTranslation(panelsCatalog);
  const { root, step, jumpOpen, setJumpOpen, jumpEnabled } = useScopedDateKeyboard({
    onStep,
    canStep,
    onJump,
    canJump,
    active,
    primary,
  });
  const allowedJump = (date: string) => active && Boolean(onJump) && !hasUnsavedEdits() && (canJump?.(date) ?? true);

  return (
    <div
      ref={root}
      className={`flex min-w-0 items-center gap-1 rounded-lg focus-within:ring-2 focus-within:ring-ring/60 ${className}`}
      role="group"
      aria-label={navigationLabel}
      data-browse-dates={active ? "true" : undefined}
      data-date-navigation-primary={primary && active ? "true" : undefined}
    >
      <DateStepButton
        direction={-1}
        label={previousLabel}
        testId={previousTestId}
        disabled={!active || !canStep(-1)}
        onStep={step}
      />
      <div className="min-w-0 flex-1">
        {children}
        {showKeyboardDefault && primary && active && (
          <span className="block text-xs text-muted-foreground">{t("panels.keyboardDefault")}</span>
        )}
      </div>
      <DateStepButton
        direction={1}
        label={nextLabel}
        testId={nextTestId}
        disabled={!active || !canStep(1)}
        onStep={step}
      />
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
  const step = (direction: DateDirection) =>
    stepDateRange(browsingAnchor(value, toIsoLocalDate(new Date())), direction, props.unit, bounds);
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
