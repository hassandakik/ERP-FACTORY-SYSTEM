import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { getQueryFn } from "@/lib/queryClient";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { GC_LSHI_MOVEMENT_START, type GcLshiMovement } from "@shared/gcLshiMovement";

function movementLabel(amount: number | null | undefined, formatAmount: (amount: number) => string) {
  if (amount == null || !Number.isFinite(amount)) return "Unavailable";
  if (amount === 0) return formatAmount(0);
  return amount > 0 ? `${formatAmount(amount)} owed` : `${formatAmount(-amount)} net reduction`;
}

export function useGcLshiMovement(companyId: number | undefined, enabled: boolean, asOf?: string, fromDate?: string) {
  const visible = enabled && (!asOf || asOf >= GC_LSHI_MOVEMENT_START);
  const params = new URLSearchParams({ expectedCompany: String(companyId) });
  if (asOf) params.set("asOf", asOf);
  if (fromDate && fromDate > GC_LSHI_MOVEMENT_START) params.set("fromDate", fromDate);
  const {
    data,
    isError,
    isPending,
    refetch: refetchMovement,
  } = useQuery({
    queryKey: erpCompanyDataKey(`/api/stats/net-position/gc-lshi-movement?${params}`, companyId),
    queryFn: getQueryFn<GcLshiMovement | null>({ on401: "throw" }),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
    enabled: visible,
  });
  const result = visible && !isError && data != null && data.companyId === companyId ? data : undefined;
  return { visible, result, isPending, refetch: () => visible && refetchMovement() };
}

export function GcLshiMovementRow({
  result,
  isPending,
  fromDate,
}: {
  result?: GcLshiMovement | null;
  isPending: boolean;
  fromDate?: string;
}) {
  const formatAmount = useDisplayUsdFormatter();
  const included = result?.netPayableUsd != null && Number.isFinite(result.netPayableUsd);
  const start = fromDate && fromDate > GC_LSHI_MOVEMENT_START ? fromDate : GC_LSHI_MOVEMENT_START;

  return (
    <details className="group overflow-hidden rounded-md border border-border/60" data-testid="gc-lshi-movement">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-2 gap-y-1 bg-rose-50/60 px-3 py-2 text-sm font-semibold hover-elevate dark:bg-rose-950/30 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <ChevronRight
            className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-open:rotate-90"
            aria-hidden="true"
          />
          GC–LSHI: Movement Since {start === GC_LSHI_MOVEMENT_START ? "Dec 9, 2026" : start}
          <span className="text-xs font-normal text-muted-foreground">
            {included ? "Included in Net Position totals" : isPending ? "Calculating…" : "Voucher details unavailable"}
          </span>
        </span>
        <span className="ms-auto font-mono font-bold tabular-nums text-destructive-soft-foreground">
          {isPending ? "Loading…" : movementLabel(result?.netPayableUsd, formatAmount)}
        </span>
      </summary>
      <GcLshiMovementDetails result={result} />
    </details>
  );
}

function GcLshiMovementDetails({ result }: { result?: GcLshiMovement | null }) {
  const formatAmount = useDisplayUsdFormatter();
  return (
    <div className="space-y-2 border-t px-3 py-2 text-sm">
      <p className="text-muted-foreground">
        Posted activity only{result ? ` through ${result.asOf}` : ""}. Excludes the historical balance; this is not
        profit.
      </p>
      {result?.count === 0 && <p>No posted movements in this window.</p>}
      {result && result.count > result.vouchers.length && (
        <p>
          Showing the latest {result.vouchers.length} of {result.count} vouchers. The amount above includes all.
        </p>
      )}
      {result?.vouchers.map((voucher) => (
        <div key={voucher.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2">
          <span>
            {voucher.date} ·{" "}
            <Link className="underline" href={`/voucher-detail/${voucher.id}`}>
              {voucher.number}
            </Link>
            {voucher.description ? ` · ${voucher.description}` : ""}
          </span>
          <span className="tabular-nums">{movementLabel(voucher.movementUsd, formatAmount)}</span>
        </div>
      ))}
    </div>
  );
}
