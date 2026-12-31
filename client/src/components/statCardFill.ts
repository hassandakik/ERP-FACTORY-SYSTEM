import type { StatTone } from "@/components/StatCard";

/** The coloured look of a StatCard: a soft card with a solid icon. One colour means the same thing on every page. */
export const filledToneStyles: Record<StatTone, { card: string; icon: string }> = {
  default: { card: "border-border bg-muted/60", icon: "bg-muted-foreground text-background" },
  primary: { card: "border-primary/25 bg-primary/8 dark:bg-primary/15", icon: "bg-primary text-primary-foreground" },
  success: { card: "border-success/25 bg-success-soft", icon: "bg-success text-success-foreground" },
  warning: { card: "border-warning/25 bg-warning-soft", icon: "bg-warning text-warning-foreground" },
  destructive: {
    card: "border-destructive/25 bg-destructive-soft",
    icon: "bg-destructive text-destructive-foreground",
  },
  info: { card: "border-info/25 bg-info-soft", icon: "bg-info text-info-foreground" },
  "chart-2": { card: "border-chart-2/25 bg-chart-2/8 dark:bg-chart-2/15", icon: "bg-chart-2 text-white" },
  "chart-3": { card: "border-chart-3/25 bg-chart-3/8 dark:bg-chart-3/15", icon: "bg-chart-3 text-white" },
  "chart-4": { card: "border-chart-4/25 bg-chart-4/8 dark:bg-chart-4/15", icon: "bg-chart-4 text-white" },
  "chart-5": { card: "border-chart-5/25 bg-chart-5/8 dark:bg-chart-5/15", icon: "bg-chart-5 text-white" },
};

/** Row, title and tone classes of a StatCard, plain or filled. */
export function statCardLook(filled: boolean, tone: StatTone, plain: { bg: string; fg: string }) {
  if (!filled) {
    return {
      card: "",
      row: "justify-between",
      value: "",
      titleClass: "text-[11px] font-semibold uppercase tracking-wider",
      icon: `${plain.bg} ${plain.fg}`,
    };
  }
  const look = filledToneStyles[tone];
  return {
    card: `rounded-2xl shadow-none ${look.card}`,
    row: "flex-row-reverse justify-end max-sm:gap-2",
    // Hugs the title in Arabic too, where a figure would otherwise align to the far side.
    value: "max-w-full self-start",
    titleClass: "text-xs font-medium",
    icon: `max-sm:h-7 max-sm:w-7 ${look.icon}`,
  };
}
