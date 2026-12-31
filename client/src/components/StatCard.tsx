import { isValidElement, memo, type ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LucideIcon, ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { statCardLook } from "@/components/statCardFill";

export type StatTone =
  | "default"
  | "primary"
  | "success"
  | "warning"
  | "destructive"
  | "info"
  | "chart-2"
  | "chart-3"
  | "chart-4"
  | "chart-5";

const toneStyles: Record<StatTone, { bg: string; fg: string }> = {
  default: { bg: "bg-muted", fg: "text-foreground" },
  primary: { bg: "bg-primary/10", fg: "text-primary" },
  success: { bg: "bg-success-soft", fg: "text-success-soft-foreground" },
  warning: { bg: "bg-warning-soft", fg: "text-warning-soft-foreground" },
  destructive: { bg: "bg-destructive-soft", fg: "text-destructive-soft-foreground" },
  info: { bg: "bg-info-soft", fg: "text-info-soft-foreground" },
  "chart-2": { bg: "bg-[hsl(var(--chart-2)/0.12)]", fg: "text-[hsl(var(--chart-2))]" },
  "chart-3": { bg: "bg-[hsl(var(--chart-3)/0.12)]", fg: "text-[hsl(var(--chart-3))]" },
  "chart-4": { bg: "bg-[hsl(var(--chart-4)/0.12)]", fg: "text-[hsl(var(--chart-4))]" },
  "chart-5": { bg: "bg-[hsl(var(--chart-5)/0.12)]", fg: "text-[hsl(var(--chart-5))]" },
};

/** Colour of the big number when it carries meaning (good/bad/caution). */
export type StatValueTone = "default" | "success" | "warning" | "destructive";

const valueToneStyles: Record<StatValueTone, string> = {
  default: "",
  success: "text-success",
  warning: "text-warning-soft-foreground",
  destructive: "text-destructive",
};

const legacyTones = new Map<string, StatTone>([
  ["emerald", "success"],
  ["green", "success"],
  ["good", "success"],
  ["success", "success"],
  ["amber", "warning"],
  ["orange", "warning"],
  ["yellow", "warning"],
  ["warn", "warning"],
  ["warning", "warning"],
  ["rose", "destructive"],
  ["red", "destructive"],
  ["bad", "destructive"],
  ["danger", "destructive"],
  ["destructive", "destructive"],
  ["cyan", "info"],
  ["teal", "info"],
  ["sky", "info"],
  ["info", "info"],
  ["slate", "default"],
  ["gray", "default"],
  ["neutral", "default"],
  ["muted", "default"],
]);
/** Maps the colour names older page cards used to the shared tones. */
export function statToneFromColor(color: string | undefined): StatTone {
  return legacyTones.get(color ?? "") ?? "primary";
}

/** Reads the colour family (emerald, rose …) out of an old Tailwind text, bg, border or from class string. */
export function statToneFromClass(className: string | undefined): StatTone {
  const match = /(?:^|\s)(?:[a-z-]+:)*(?:bg|text|border|from)-([a-z]+)-\d/.exec(className ?? "");
  return statToneFromColor(match?.[1]);
}

/** Value colour for a tone that carries meaning; brand tones keep the default colour. */
export function statValueToneFor(tone: StatTone): StatValueTone {
  return tone === "success" || tone === "warning" || tone === "destructive" ? tone : "default";
}

export interface StatCardProps {
  title: string;
  value: React.ReactNode;
  /** Small text after the value, e.g. "kg" or "bales". */
  unit?: ReactNode;
  valueTone?: StatValueTone;
  /** Smaller type for dense grids inside panels. */
  compact?: boolean;
  /** A soft coloured card with a solid icon in front, for a page's main figures. */
  filled?: boolean;
  change?: string;
  changeType?: "positive" | "negative" | "neutral";
  /** A lucide icon component, or an already-rendered icon element. */
  icon?: LucideIcon | ReactNode;
  tone?: StatTone;
  hint?: ReactNode;
  /** Extra content under the value, e.g. a breakdown row. */
  footer?: ReactNode;
  loading?: boolean;
  onClick?: () => void;
  /** For a card that filters: whether its filter is on. Marks the card and tells screen readers. */
  selected?: boolean;
  className?: string;
  "data-testid"?: string;
}

type CardText = Pick<StatCardProps, "title" | "value" | "unit" | "change" | "hint" | "footer" | "onClick">;

/** A clickable card's short spoken name, only when it covers all the card shows; otherwise its own text names it. */
function shortCardName({ title, value, unit, change, hint, footer, onClick }: CardText): string | undefined {
  const plainValue = typeof value === "string" || typeof value === "number";
  const showsMore = [unit, change, hint, footer].some(Boolean);
  return onClick && plainValue && !showsMore ? `${title}: ${value}` : undefined;
}

/** What makes a card a button: keyboard access, its name, and whether its filter is on. */
function clickableCardProps(
  name: string | undefined,
  onClick: StatCardProps["onClick"],
  selected: StatCardProps["selected"]
) {
  if (!onClick) return undefined;
  return {
    tabIndex: 0,
    "aria-pressed": selected,
    "aria-label": name,
    onClick,
    onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      onClick();
    },
  };
}

/**
 * StatCard — canonical KPI tile used across all dashboards (ERP, POS, Factory,
 * Properties, etc). Provides a consistent grammar: title, big value, optional
 * delta, icon, and tone. Supports a loading skeleton state.
 */
function StatCardComponent({
  title,
  value,
  change,
  changeType = "neutral",
  icon,
  unit,
  valueTone = "default",
  compact = false,
  filled = false,
  tone = "primary",
  hint,
  footer,
  loading,
  onClick,
  selected,
  className,
  "data-testid": testId,
}: StatCardProps) {
  const isClickable = !!onClick;
  // The space in the title keeps the shown words matching this name ("Active 0", not "Active0").
  const spokenName = shortCardName({ title, value, unit, change, hint, footer, onClick });
  const ChangeIcon = changeType === "positive" ? ArrowUpRight : changeType === "negative" ? ArrowDownRight : Minus;
  const look = statCardLook(filled, tone, toneStyles[tone]);
  const iconNode: ReactNode = !icon
    ? null
    : isValidElement(icon)
      ? icon
      : (() => {
          const Icon = icon as LucideIcon;
          return <Icon className="h-4.5 w-4.5 sm:h-5 sm:w-5" />;
        })();
  const slug = title
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");

  const renderSkeleton = () => (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <span className={cn("min-w-0 wrap-break-word text-muted-foreground", look.titleClass)}>
        {title}
        {spokenName && " "}
      </span>
      {loading ? (
        <Skeleton className="h-7 w-24 max-w-full" />
      ) : (
        <StatValue {...{ value, unit, compact, valueTone }} lookClass={look.value} slug={slug} />
      )}
      {buildLoading(loading, change, changeType, slug, ChangeIcon)}
      {!loading && hint && <span className="min-w-0 wrap-break-word text-xs text-muted-foreground">{hint}</span>}
      {!loading && footer ? <div className="mt-1 min-w-0 border-t pt-2 text-xs">{footer}</div> : null}
    </div>
  );
  return (
    <Card
      className={cn(
        "min-w-0 max-w-full",
        compact ? "p-3" : "p-3 sm:p-5",
        look.card,
        isClickable &&
          "cursor-pointer hover-elevate active-elevate-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected && "border-primary ring-2 ring-primary",
        className
      )}
      role={isClickable ? "button" : undefined}
      {...clickableCardProps(spokenName, onClick, selected)}
      data-responsive-stat-card="true"
      data-testid={testId ?? `card-stat-${slug}`}
    >
      <div className={cn("flex min-w-0 items-start gap-3", look.row)}>
        {renderSkeleton()}
        {buildIconNode(iconNode, compact, look.icon)}
      </div>
    </Card>
  );
}

export const StatCard = memo(StatCardComponent);

function StatValue({
  value,
  unit,
  compact,
  valueTone,
  lookClass,
  slug,
}: Pick<StatCardProps, "value" | "unit" | "compact"> & { valueTone: StatValueTone; lookClass: string; slug: string }) {
  return (
    <span
      className={cn(
        "min-w-0 wrap-break-word font-semibold leading-tight tracking-tight tabular-nums",
        compact ? "text-lg sm:text-xl" : "text-xl min-[360px]:text-2xl sm:text-3xl",
        valueToneStyles[valueTone],
        lookClass
      )}
      data-testid={`text-stat-value-${slug}`}
    >
      {value}
      {unit ? <span className="ms-1 text-xs font-normal text-muted-foreground">{unit}</span> : null}
    </span>
  );
}

function buildLoading(
  loading: StatCardProps["loading"],
  change: StatCardProps["change"],
  changeType: "positive" | "negative" | "neutral",
  slug: string,
  ChangeIcon: LucideIcon
) {
  return (
    !loading &&
    change && (
      <span
        className={cn(
          "inline-flex min-w-0 items-start gap-0.5 wrap-break-word text-xs font-medium tabular-nums",
          changeType === "positive"
            ? "text-success"
            : changeType === "negative"
              ? "text-destructive"
              : "text-muted-foreground"
        )}
        data-testid={`text-stat-delta-${slug}`}
      >
        <ChangeIcon className="mt-0.5 h-3 w-3 shrink-0" />
        <span className="min-w-0 wrap-break-word">{change}</span>
      </span>
    )
  );
}

function buildIconNode(iconNode: React.ReactNode, compact: boolean, toneClass: string) {
  return (
    iconNode && (
      <div
        className={cn(
          "flex shrink-0 items-center justify-center rounded-lg [&_svg]:h-4.5 [&_svg]:w-4.5",
          compact ? "h-9 w-9" : "h-9 w-9 sm:h-11 sm:w-11 sm:[&_svg]:h-5 sm:[&_svg]:w-5",
          toneClass
        )}
        aria-hidden="true"
      >
        {iconNode}
      </div>
    )
  );
}
