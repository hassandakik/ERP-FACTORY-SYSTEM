// Extracted from ./ProductionBonusWeeklySheetLinkedDailyProgress.tsx
import { type ReactNode } from "react";

/** Display only: calculated amounts/eligibility come from the checkout API. */
export type BonusSheetDay = {
  date: string;
  target: number;
  produced: number;
  extra: number;
  category: string;
  issue: string | null;
  status: string;
  linkGroupId: number | null;
};

export type BonusSheetWorker = {
  workerId: number;
  workerName: string;
  days: BonusSheetDay[];
  target: number;
  produced: number;
  extra: number;
  amount: number;
  weeklyAmount: number;
  weeklyProjected: boolean;
  weeklyApproved: boolean;
  readyDays: number;
  paidDays: number;
  needsSetup: number;
  blockedDays: number;
  weeklyDays: number;
};

export type Props = {
  from: string;
  to: string;
  workers: BonusSheetWorker[];
  selected: number[];
  onToggle: (workerId: number, checked: boolean) => void;
  manualMode?: boolean;
  manualAmounts?: Record<number, string>;
  onAmountChange?: (workerId: number, amount: string) => void;
  manuallyPaidIds?: number[];
  renderDayActions?: (workerId: number, date: string) => ReactNode;
  loading: boolean;
};

export const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
};

export const avatarStyles = [
  "bg-brand/15 text-brand-soft-foreground",
  "bg-brand/15 text-brand-soft-foreground",
  "bg-warning-soft text-warning-soft-foreground",
  "bg-tone-teal/15 text-tone-teal-ink",
  "bg-destructive-soft text-destructive-soft-foreground",
];
