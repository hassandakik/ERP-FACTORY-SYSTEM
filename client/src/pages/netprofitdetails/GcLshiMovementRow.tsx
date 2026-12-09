import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { getQueryFn } from "@/lib/queryClient";
import { GC_LSHI_MOVEMENT_START, type GcLshiMovement } from "@shared/gcLshiMovement";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
function movementLabel(amount: number | null | undefined) {
  if (amount == null || !Number.isFinite(amount)) return "Unavailable";
  if (amount === 0) return usd.format(0);
  return amount > 0 ? `${usd.format(amount)} owed` : `${usd.format(-amount)} net reduction`;
}

export function GcLshiMovementRow({ companyId, asOf }: { companyId: number; asOf?: string }) {
  const params = new URLSearchParams({ expectedCompany: String(companyId) });
  if (asOf) params.set("asOf", asOf);
  const { data, isError, isPending } = useQuery({
    queryKey: erpCompanyDataKey(`/api/stats/net-position/gc-lshi-movement?${params}`, companyId),
    queryFn: getQueryFn<GcLshiMovement | null>({ on401: "throw" }),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
    enabled: !asOf || asOf >= GC_LSHI_MOVEMENT_START,
  });
  if (asOf && asOf < GC_LSHI_MOVEMENT_START) return null;
  const result = !isError && data?.companyId === companyId ? data : undefined;

  return (
    <details className="group overflow-hidden rounded-md border border-border/60" data-testid="gc-lshi-movement">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-2 gap-y-1 bg-rose-50/60 px-3 py-2 text-sm font-semibold hover-elevate dark:bg-rose-950/30 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <ChevronRight
            className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-open:rotate-90"
            aria-hidden="true"
          />
          GC–LSHI: Movement Since Dec 9, 2026
          <span className="text-xs font-normal text-muted-foreground">Not included in Net Position totals</span>
        </span>
        <span className="ml-auto font-mono font-bold tabular-nums text-destructive-soft-foreground">
          {isPending ? "Loading…" : movementLabel(result?.netPayableUsd)}
        </span>
      </summary>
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
              <a className="underline" href={`/voucher-detail/${voucher.id}`}>
                {voucher.number}
              </a>
              {voucher.description ? ` · ${voucher.description}` : ""}
            </span>
            <span className="tabular-nums">{movementLabel(voucher.movementUsd)}</span>
          </div>
        ))}
      </div>
    </details>
  );
}
