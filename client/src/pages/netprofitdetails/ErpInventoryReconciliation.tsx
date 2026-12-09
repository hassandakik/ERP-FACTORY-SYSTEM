import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { erpCompanyDataKey } from "@/erp-core/erpData";
import { getQueryFn } from "@/lib/queryClient";
import type { InventoryReconciliation } from "@shared/erpInventoryReconciliation";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function ErpInventoryReconciliation({ companyId, day }: { companyId: number; day?: string }) {
  const params = new URLSearchParams({ inventoryReconciliation: "1", expectedCompany: String(companyId) });
  if (day) params.set("day", day);
  const { data, isError, isPending } = useQuery({
    queryKey: erpCompanyDataKey(`/api/stats/net-profit?${params}`, companyId),
    queryFn: getQueryFn<InventoryReconciliation>({ on401: "throw" }),
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });
  const result = !isError && data?.companyId === companyId ? data : undefined;
  const net = result?.netEffectUsd != null ? Number(result.netEffectUsd) : null;
  return (
    <details
      className="group rounded-lg border bg-card text-card-foreground"
      data-testid="erp-inventory-shortage-ledger"
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
        <span className="font-semibold">Inventory impact on Net Position</span>
        {result && <span className="text-xs text-muted-foreground">{result.day}</span>}
        {net !== null && Number.isFinite(net) && (
          <span className={`ml-auto font-semibold tabular-nums ${net < 0 ? "text-destructive" : ""}`}>
            {net > 0 ? "+" : ""}
            {usd.format(net)}
          </span>
        )}
      </summary>
      <div className="space-y-2 border-t px-4 py-3 text-sm">
        <p className="text-xs text-muted-foreground">
          Shows supported inventory differences for this day only. It is not a new loss posting, an amount owed, or a
          complete reconciliation. Nothing here is added to either column.
        </p>
        {isPending && <p role="status">Checking inventory records…</p>}
        {!isPending && !result && <p role="status">Inventory evidence could not be loaded.</p>}
        {result?.status === "not-applicable" && (
          <p>This comparison uses ERP location inventory, not ledger-based inventory.</p>
        )}
        {result?.status === "too-large" && <p>Too many records to calculate this day from the available evidence.</p>}
        {result?.status === "available" &&
          (result.rows.length === 0 ? (
            <p>No supported differences found for this day.</p>
          ) : (
            <ul className="divide-y">
              {result.rows.map((row) => (
                <li key={row.id} className="flex items-start justify-between gap-4 py-2">
                  <span>
                    <span className="font-medium">
                      {row.kind === "sale"
                        ? "Cost already counted in Sales Report"
                        : "Offload covered a stock shortage"}
                    </span>
                    <span className="block break-words text-xs text-muted-foreground">
                      {row.code} · {row.name} · {row.location} · {row.reference}
                    </span>
                  </span>
                  <span className={`shrink-0 tabular-nums ${Number(row.effectUsd) < 0 ? "text-destructive" : ""}`}>
                    {Number(row.effectUsd) > 0 ? "+" : ""}
                    {usd.format(Number(row.effectUsd))}
                  </span>
                </li>
              ))}
            </ul>
          ))}
      </div>
    </details>
  );
}
