/**
 * SummaryCard — attendance KPI tile, on the shared StatCard.
 */
import { StatCard, statToneFromClass, statValueToneFor } from "@/components/StatCard";

export function SummaryCard({
  icon,
  label,
  value,
  color,
  testId,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  color: string;
  testId: string;
  /** Kept for callers; every card now uses the shared look. */
  modern?: boolean;
}) {
  const tone = statToneFromClass(color);
  return (
    <StatCard
      compact
      title={label}
      value={<span data-testid={testId}>{value}</span>}
      icon={icon}
      tone={tone}
      valueTone={statValueToneFor(tone)}
    />
  );
}
