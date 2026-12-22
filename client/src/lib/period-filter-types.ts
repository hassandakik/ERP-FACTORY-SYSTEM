export type PeriodPreset =
  | "all_time"
  | "today"
  | "yesterday"
  | "this_week"
  | "last_7_days"
  | "this_month"
  | "last_1_month"
  | "last_6_months"
  | "this_year"
  | "custom";

export type PeriodShortcut = Exclude<PeriodPreset, "all_time" | "custom">;

export interface PeriodFilterValue {
  fromDate: string;
  toDate: string;
  preset: PeriodPreset;
}
