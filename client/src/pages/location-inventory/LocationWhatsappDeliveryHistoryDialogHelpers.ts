// Extracted from ./LocationWhatsappDeliveryHistoryDialog.tsx
import { interfaceLocale } from "@/lib/format/formatSettings";
import { CheckCircle2, Clock3, XCircle } from "lucide-react";
import type { InventoryLocation } from "./locationInventoryTypes";
import { locationInventoryText } from "@/i18n/catalog/location-inventory";

export interface DeliveryEntry {
  id: number;
  source: "manual" | "scheduled" | "retry";
  retryOfId: number | null;
  status: "running" | "sent" | "failed" | "skipped_empty";
  includeCost: boolean;
  includeZeroStock: boolean;
  includeNegativeStock: boolean;
  stockGroupId: number | null;
  stockGroupName: string | null;
  categoryId: number | null;
  categoryName: string | null;
  initiatedByUserId: string | null;
  initiatedByUsername: string | null;
  scheduledFor: string | null;
  destinationGroupName: string | null;
  reportGeneratedAt: string | null;
  itemCount: number | null;
  pageCount: number | null;
  fileName: string | null;
  error: string | null;
  startedAt: string | null;
  completedAt: string | null;
  canRetry: boolean;
}

export interface DeliveryHistoryResponse {
  locationId: number;
  deliveries: DeliveryEntry[];
  summary: {
    latestStatus: DeliveryEntry["status"] | null;
    latestError: string | null;
    latestAt: string | null;
    lastSentAt: string | null;
    lastSentSource: DeliveryEntry["source"] | null;
    lastSentIncludeCost: boolean | null;
  };
}

export interface Props {
  location: InventoryLocation;
  companyId?: number;
  canSendWithCost: boolean;
}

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

export function sourceLabel(source: DeliveryEntry["source"]): string {
  if (source === "scheduled") return locationInventoryText("location-inventory.automatic");
  if (source === "retry") return locationInventoryText("location-inventory.retry");
  return locationInventoryText("location-inventory.manual");
}

export function statusPresentation(status: DeliveryEntry["status"]) {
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
      Icon: XCircle,
      className: "text-warning-soft-foreground",
    };
  return {
    label: locationInventoryText("location-inventory.sending2"),
    Icon: Clock3,
    className: "text-blue-600 dark:text-blue-400",
  };
}

export function newIdempotencyToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
