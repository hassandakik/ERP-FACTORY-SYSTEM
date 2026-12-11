/**
 * DashboardKPICard — dashboard KPI tile, on the shared StatCard.
 */
import type { LucideIcon } from "lucide-react";
import { StatCard, statToneFromClass } from "@/components/StatCard";

export function DashboardKPICard({
  title,
  value,
  change,
  changeType,
  icon,
  iconFgClass,
  onClick,
  testId,
}: {
  title: string;
  value: string;
  change?: string;
  changeType?: "positive" | "negative" | "neutral";
  icon: LucideIcon;
  /** Kept for callers; the shared card draws no stripe. */
  stripeClass?: string;
  iconBgClass?: string;
  iconFgClass?: string;
  onClick?: () => void;
  testId?: string;
}) {
  return (
    <StatCard
      title={title}
      value={value}
      change={change}
      changeType={changeType}
      icon={icon}
      tone={statToneFromClass(iconFgClass)}
      onClick={onClick}
      data-testid={testId}
    />
  );
}
