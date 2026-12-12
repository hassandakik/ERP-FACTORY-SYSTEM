/** Compact operational KPI card for OTW Tracking, on the shared StatCard. */
import type { ReactNode } from "react";
import { StatCard, statToneFromClass } from "@/components/StatCard";

export function SummaryCard({
  label,
  value,
  icon,
  accent,
  helper,
}: {
  label: string;
  value: string | number;
  icon: ReactNode;
  accent?: string;
  helper?: string;
}) {
  return <StatCard compact title={label} value={value} icon={icon} tone={statToneFromClass(accent)} hint={helper} />;
}
