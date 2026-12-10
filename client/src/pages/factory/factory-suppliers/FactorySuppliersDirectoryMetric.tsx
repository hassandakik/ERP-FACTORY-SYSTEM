// Extracted from ./FactorySuppliersDirectory.tsx to keep that module under the source-size cap.
import type { ReactNode } from "react";
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";
import { StatCard, statToneFromColor } from "@/components/StatCard";

export type SuppliersModel = ReturnType<typeof useFactorySuppliersModel>;

export function Metric({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  tone: "blue" | "emerald" | "violet";
}) {
  return <StatCard title={label} value={value} icon={icon} tone={statToneFromColor(tone)} />;
}
