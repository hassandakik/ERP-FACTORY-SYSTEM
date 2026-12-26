// Extracted from ./FactoryLoadingDispatch.tsx to keep that module under the source-size cap.
import type { FormEvent } from "react";
import { Loader2, Package } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FACTORY_DISPATCH_TRIP_STATUS_LABELS, type FactoryDispatchTripStatus } from "@shared/factoryStatusPresentation";
import { formatNumber } from "@/lib/format/numbers";
import { StatCard as SharedStatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";

interface OrderBale {
  id: number;
  baleId: number;
  weight: string | number;
}

export interface LoadingOrder {
  id: number;
  status: string;
  customerName?: string | null;
  containerNumber?: string | null;
  bales: OrderBale[];
}

type TripStatus = FactoryDispatchTripStatus;

export interface DispatchTrip {
  id: number;
  orderId: number;
  dispatchNumber: number;
  status: TripStatus;
  containerNumberSnapshot?: string | null;
  truckPlate: string | null;
  driverName: string | null;
  destination: string | null;
  notes: string | null;
  createdAt: string;
  createdByUsername?: string;
  updatedAt?: string;
  closedAt?: string | null;
  scannedBales?: number | string;
  scannedWeightKg?: number | string;
}

export interface DispatchList {
  orderId: number;
  containerNumber: string | null;
  dispatches: DispatchTrip[];
}

export interface TripForm {
  tripNumber: string;
  notes: string;
}

export type TripFilter = "all" | "open" | "closed";

export const blankForm: TripForm = { tripNumber: "", notes: "" };

export const activeOrderStatuses = new Set(["DRAFT", "LOADING", "PENDING_VERIFICATION"]);

export function tripPath(orderId: number, dispatchId?: number): string {
  return "/factory/sales/loading/dispatch/" + orderId + (dispatchId ? "/" + dispatchId : "");
}

export function numberValue(raw: number | string | undefined): number {
  const n = Number(raw ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function printNumber(n: number, digits = 0): string {
  return formatNumber(n, { maximumFractionDigits: digits });
}

export async function getJson<T>(url: string): Promise<T> {
  // After a rolling deployment some intermediaries can briefly return the
  // SPA HTML shell for an API GET. Never interpret it as dispatch evidence.
  // One cache-busted retry allows the client to recover without operator
  // action while preserving real JSON errors and authorization responses.
  for (let attempt = 0; attempt < 2; attempt++) {
    const requestUrl = attempt === 0 ? url : url + (url.includes("?") ? "&" : "?") + "_dispatch_retry=" + Date.now();
    const response = await fetch(requestUrl, {
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "application/json", "Cache-Control": "no-cache" },
    });
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("application/json")) {
      // Retry only successful non-JSON responses. A 401, 403, 404, or 5xx
      // should not be masked by retrying an unrelated fallback page.
      if (response.ok && attempt === 0) continue;
      throw new Error(
        factoryLoadingText("factory-loading.dispatchApiReturnedInstead", {
          contentType: String(contentType || factoryLoadingText("factory-loading.anUnknownContentType")),
          status: String(response.status),
        })
      );
    }
    const body = await response.json();
    if (!response.ok) {
      throw new Error(
        body?.message ||
          factoryLoadingText("factory-loading.unableToLoadDispatch2", { status: String(response.status) })
      );
    }
    return body as T;
  }
  throw new Error(factoryLoadingText("factory-loading.dispatchApiDidNot"));
}

export function getError(error: unknown): string {
  return error instanceof Error ? error.message : factoryLoadingText("factory-loading.anUnexpectedErrorOccurred");
}

export function fromTrip(trip: DispatchTrip): TripForm {
  return {
    tripNumber: String(trip.dispatchNumber),
    notes: trip.notes ?? "",
  };
}

export function TripStatusBadge({ status }: { status: TripStatus }) {
  return <StatusBadge status={status} label={FACTORY_DISPATCH_TRIP_STATUS_LABELS[status]} showIcon={false} />;
}

export function StatCard({
  label,
  value,
  unit,
  icon,
}: {
  label: string;
  value: string;
  unit?: string;
  icon: typeof Package;
}) {
  return (
    <SharedStatCard
      compact
      title={label}
      value={value}
      unit={unit}
      icon={icon}
      data-testid={"stat-" + label.toLowerCase().replace(/\s+/g, "-")}
    />
  );
}

export function TripEditor({
  open,
  onOpenChange,
  value,
  onChange,
  onSubmit,
  title,
  submitLabel,
  busy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: TripForm;
  onChange: (next: TripForm) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  title: string;
  submitLabel: string;
  busy: boolean;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t("factory-loading.chooseAUniqueTrip")}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" data-testid="dispatch-trip-form">
          <div className="space-y-1.5">
            <Label htmlFor="dispatch-trip-number">{t("factory-loading.tripNumber2")}</Label>
            <NumericInput
              id="dispatch-trip-number"
              min={1}
              max={2147483647}
              step={1}
              required
              value={value.tripNumber}
              placeholder="e.g. 1"
              onChange={(e) => onChange({ ...value, tripNumber: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dispatch-notes">{t("factory-loading.notes")}</Label>
            <Textarea
              id="dispatch-notes"
              maxLength={3000}
              rows={3}
              value={value.notes}
              placeholder={t("factory-loading.optionalInstructionsOrLoading")}
              onChange={(e) => onChange({ ...value, notes: e.target.value })}
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              {t("factory-loading.cancel")}
            </Button>
            <Button type="submit" disabled={busy} data-testid="button-save-dispatch">
              {busy && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
