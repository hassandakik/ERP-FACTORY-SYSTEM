import type { ReactNode } from "react";
import { StatCard, statToneFromColor } from "@/components/StatCard";

/** One Production Targets dashboard KPI card, on the shared StatCard. */
export function PremiumKpiCard({
  label,
  value,
  icon,
  tone,
  subline,
}: {
  label: string;
  value: string | number;
  icon: ReactNode;
  tone: "violet" | "green" | "blue" | "amber" | "red";
  subline: ReactNode;
}) {
  return <StatCard title={label} value={value} icon={icon} tone={statToneFromColor(tone)} footer={subline} />;
}
