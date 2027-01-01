// Extracted from ./FactoryLoadingDispatch.tsx to keep that module under the source-size cap.
import { Package } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { FACTORY_DISPATCH_TRIP_STATUS_LABELS, type FactoryDispatchTripStatus } from "@shared/factoryStatusPresentation";
import { formatNumber } from "@/lib/format/numbers";
import { StatCard as SharedStatCard } from "@/components/StatCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormNumberField, FormTextareaField } from "@/components/form-dialog/FormDialogFields";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { numberText } from "@/components/form-dialog/formSchemas";
import { z } from "zod";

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

const tripSchema = z.object({
  tripNumber: numberText({ integer: true, positive: true }),
  notes: z.string(),
});

export function TripEditor({
  open,
  onOpenChange,
  startValues,
  onSubmit,
  title,
  submitLabel,
  busy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the window shows each time it opens. */
  startValues: TripForm;
  onSubmit: (values: TripForm) => unknown;
  title: string;
  submitLabel: string;
  busy: boolean;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const form = useFormDialogForm(tripSchema, startValues);
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={title}
      description={t("factory-loading.chooseAUniqueTrip")}
      resetValues={startValues}
      onSubmit={onSubmit}
      pending={busy}
      submit={{ label: submitLabel, testId: "button-save-dispatch" }}
      otherErrors="caller"
      contentClassName="max-w-lg"
      formTestId="dispatch-trip-form"
    >
      <FormNumberField
        control={form.control}
        name="tripNumber"
        label={t("factory-loading.tripNumber2")}
        required
        inputProps={{ min: 1, max: 2147483647, step: 1, placeholder: "e.g. 1" }}
      />
      <FormTextareaField
        control={form.control}
        name="notes"
        label={t("factory-loading.notes")}
        textareaProps={{ maxLength: 3000, rows: 3, placeholder: t("factory-loading.optionalInstructionsOrLoading") }}
      />
    </FormDialog>
  );
}
