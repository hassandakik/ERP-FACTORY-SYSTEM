import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type CardTone = "emerald" | "blue" | "amber" | "violet" | "teal" | "neutral";

const toneClasses: Record<CardTone, { border: string; glow: string; icon: string }> = {
  emerald: {
    border: "border-success-soft-border",
    glow: "bg-success-soft",
    icon: "bg-success-soft text-success-soft-foreground",
  },
  blue: {
    border: "border-blue-500/35",
    glow: "bg-blue-400/10",
    icon: "bg-blue-500/15 text-blue-600 dark:text-blue-300",
  },
  amber: {
    border: "border-warning-soft-border",
    glow: "bg-warning-soft",
    icon: "bg-warning-soft text-warning-soft-foreground",
  },
  violet: {
    border: "border-violet-500/35",
    glow: "bg-violet-400/10",
    icon: "bg-violet-500/15 text-violet-600 dark:text-violet-300",
  },
  teal: {
    border: "border-teal-500/35",
    glow: "bg-teal-400/10",
    icon: "bg-teal-500/15 text-teal-600 dark:text-teal-300",
  },
  neutral: {
    border: "border-border/70",
    glow: "bg-muted",
    icon: "bg-muted text-muted-foreground",
  },
};

export function StatCard({
  title,
  value,
  sub,
  valueClass,
  accent,
  tone,
  icon,
  extraLine,
}: {
  title: string;
  value: string;
  sub?: string;
  valueClass?: string;
  accent?: "green" | "red" | "neutral";
  tone?: CardTone;
  icon?: ReactNode;
  extraLine?: { label: string; value: string };
}) {
  const resolvedTone: CardTone = tone ?? (accent === "green" ? "emerald" : accent === "red" ? "neutral" : "neutral");
  const palette = toneClasses[resolvedTone];
  return (
    <Card
      className={cn(
        "relative isolate min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm transition-[border-color,box-shadow] hover:shadow-md dark:bg-card",
        palette.border,
        accent === "red" && "border-destructive-soft-border",
        accent === "green" && "border-success-soft-border"
      )}
    >
      <div className={cn("pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full blur-2xl", palette.glow)} />
      <CardContent className="relative flex h-full min-h-[138px] flex-col justify-between gap-3 p-4">
        <div className="flex min-w-0 items-center gap-3">
          {icon && (
            <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", palette.icon)}>
              {icon}
            </span>
          )}
          <p className="min-w-0 text-xs font-semibold leading-snug text-muted-foreground">{title}</p>
        </div>
        <div className="min-w-0">
          <p className={cn("break-words text-[clamp(1.3rem,2vw,1.85rem)] font-extrabold leading-tight tracking-tight tabular-nums text-foreground", valueClass)}>
            {value}
          </p>
          {extraLine && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-xs">
              <span className="text-muted-foreground">{extraLine.label}</span>
              <span className="font-semibold tabular-nums text-foreground/80">{extraLine.value}</span>
            </div>
          )}
          {sub && <p className="mt-1.5 text-xs leading-snug text-muted-foreground">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  );
}
