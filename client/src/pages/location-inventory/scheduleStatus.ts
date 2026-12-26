// Extracted from ./LocationWhatsappScheduleDialog.tsx to keep that module under the source-size cap.
import { interfaceLocale } from "@/lib/format/formatSettings";
import { AlertTriangle, CheckCircle2, Clock3, XCircle } from "lucide-react";
import type { InventoryLocation } from "./locationInventoryTypes";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

export type ScheduleFrequency = "daily" | "selected_days";

export interface ScheduleConfig {
  locationId: number;
  enabled: boolean;
  frequency: ScheduleFrequency;
  daysOfWeek: number[];
  sendTime: string;
  timezone: string;
  includeCost: boolean;
  includeZeroStock: boolean;
  includeNegativeStock: boolean;
  stockGroupId: number | null;
  categoryId: number | null;
  lastAttemptAt: string | null;
  lastSentAt: string | null;
  lastScheduledFor: string | null;
  lastStatus: string | null;
  lastError: string | null;
  nextSendAt: string | null;
}

export interface LookupRow {
  id: number;
  name: string;
  active?: boolean;
}

export interface LocationWhatsappScheduleDialogProps {
  location: InventoryLocation;
  companyId?: number;
  canSendWithCost: boolean;
}

export const DAYS = [
  {
    value: 1,
    get label() {
      return locationInventoryText("location-inventory.mon");
    },
  },
  {
    value: 2,
    get label() {
      return locationInventoryText("location-inventory.tue");
    },
  },
  {
    value: 3,
    get label() {
      return locationInventoryText("location-inventory.wed");
    },
  },
  {
    value: 4,
    get label() {
      return locationInventoryText("location-inventory.thu");
    },
  },
  {
    value: 5,
    get label() {
      return locationInventoryText("location-inventory.fri");
    },
  },
  {
    value: 6,
    get label() {
      return locationInventoryText("location-inventory.sat");
    },
  },
  {
    value: 0,
    get label() {
      return locationInventoryText("location-inventory.sun");
    },
  },
];

export const COMMON_TIMEZONES = [
  "Africa/Lubumbashi",
  "Africa/Johannesburg",
  "Africa/Kinshasa",
  "Asia/Beirut",
  "Europe/London",
  "America/New_York",
  "UTC",
];

export function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(interfaceLocale(), {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function scheduleStatus(status: string | null) {
  if (status === "sent")
    return {
      label: locationInventoryText("location-inventory.sent2"),
      Icon: CheckCircle2,
      className: "text-success-soft-foreground",
    };
  if (status === "failed")
    return { label: locationInventoryText("location-inventory.failed"), Icon: XCircle, className: "text-destructive" };
  if (status === "skipped_empty")
    return {
      label: locationInventoryText("location-inventory.noMatchingStock"),
      Icon: AlertTriangle,
      className: "text-warning-soft-foreground",
    };
  if (status === "running")
    return {
      label: locationInventoryText("location-inventory.sending2"),
      Icon: Clock3,
      className: "text-blue-600 dark:text-blue-400",
    };
  return null;
}
