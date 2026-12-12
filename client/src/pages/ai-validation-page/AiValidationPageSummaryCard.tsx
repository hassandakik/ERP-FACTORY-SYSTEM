// Extracted from ./AiValidationPage.tsx
import { type SummaryCardProps } from "./useAiValidationPageState";
import { StatCard, statToneFromColor, statValueToneFor } from "@/components/StatCard";

export function SummaryCard({ label, value, variant = "default" }: SummaryCardProps) {
  const tone = statToneFromColor(variant === "default" ? "neutral" : variant);
  return <StatCard compact title={label} value={value} tone={tone} valueTone={statValueToneFor(tone)} />;
}
