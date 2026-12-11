/**
 * KpiCard — Factory financial snapshot tile, on the shared StatCard.
 */
import type { LucideIcon } from "lucide-react";
import { StatCard, statToneFromColor, statValueToneFor } from "@/components/StatCard";

export function KpiCard({
  icon,
  title,
  value,
  sub,
  color = "default",
  loading = false,
}: {
  icon: LucideIcon;
  title: string;
  value: string;
  sub?: string;
  color?: "default" | "green" | "amber" | "red" | "blue" | "purple";
  loading?: boolean;
}) {
  const slug = title.toLowerCase().replace(/\s+/g, "-");
  const tone = statToneFromColor(color === "default" ? "neutral" : color);
  return (
    <StatCard
      compact
      title={title}
      value={<span data-testid={`value-${slug}`}>{value}</span>}
      hint={sub}
      icon={icon}
      tone={tone}
      valueTone={statValueToneFor(tone)}
      loading={loading}
      data-testid={`kpi-card-${slug}`}
    />
  );
}
