/**
 * Golden Coast operations — shared presentation and request helpers.
 *
 * The request id, money and error text, readiness banner and cache invalidation
 * the monthly close uses.
 */
import { interfaceLocale } from "@/lib/format/formatSettings";
import { formatUsd } from "@/lib/moneyDisplay";
import { AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { SpMessage, spText } from "@/i18n/catalog/sp";
import { apiRequest } from "@/lib/queryClient";
import { refreshLists } from "@/lib/refreshGroups";

export function makeRequestId(prefix: string): string {
  const randomPart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "")
      : Math.random().toString(16).slice(2);
  return `${prefix}:${Date.now()}:${randomPart}`.slice(0, 64);
}

/** A `2026-12` period as its month name and year. */
export function monthLabel(periodMonth: string): string {
  const [year, month] = periodMonth.split("-").map(Number);
  if (!year || !month) return periodMonth;
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(interfaceLocale(), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function money(value: unknown): string {
  const amount = Number(value ?? 0);
  const normalized = Number.isFinite(amount) ? amount : 0;
  return formatUsd(normalized, 2);
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return spText("sp.requestFailedRefresh");
}

export async function readJson<T>(url: string): Promise<T> {
  const response = await apiRequest("GET", url);
  return (await response.json()) as T;
}

/**
 * Drop every cached Golden Coast readiness payload plus the SP sales list, so
 * balances shown after a posting are re-read from the server rather than
 * recomputed on the client.
 */
export function useReadinessInvalidation(): () => void {
  return () => {
    refreshLists([
      {
        predicate: (query) => String(query.queryKey[0] ?? "").startsWith("/api/sp/golden-coast/"),
      },
      ["/api/sp/sales"],
    ]);
  };
}

export function ReadinessState({
  loading,
  error,
  ready,
  readyText,
  blockedText,
}: {
  loading: boolean;
  error: unknown;
  ready: boolean;
  readyText: string;
  blockedText: string;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        <SpMessage k="sp.checkingLiveReadiness" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
        <span>{errorMessage(error)}</span>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2 rounded-md border p-3 text-sm">
      {ready ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <span>{ready ? readyText : blockedText}</span>
    </div>
  );
}
