// Extracted from ./TabTruckLocation.tsx
import { cn } from "@/lib/utils";
import { groupBySupplier } from "./helpers";
import { STATUS_BADGE as STATUS_BADGE_MAP } from "./types";
import { ErpMobileRecordCard, ErpMobileRecordList } from "@/components/ui/erp-mobile-records";
import type { useTabTruckLocationModel } from "./TabTruckLocationModel";

export function TabTruckLocationSection1({ m }: { m: ReturnType<typeof useTabTruckLocationModel> }) {
  return (
    <div className="space-y-4" data-testid="git-trucks-cards">
      {m.visibleShops.map((shop, shopIndex) => {
        const shopRows = m.visibleRows.filter((r) => (r.shopName ?? r.companyName ?? "Unknown") === shop);
        const supplierGroups = groupBySupplier(shopRows);
        return (
          <section key={shop} className="space-y-2" data-testid={"git-trucks-shop-" + shop}>
            <h3
              className={cn(
                "rounded-xl border px-3 py-3 text-center text-sm font-bold uppercase tracking-wide text-white shadow-sm",
                shopIndex % 2 === 0
                  ? "border-violet-500/40 bg-gradient-to-r from-violet-800 to-purple-600"
                  : "border-blue-500/40 bg-gradient-to-r from-blue-800 to-blue-600"
              )}
            >
              <span className="block">{shop}</span>
              <span className="mt-1 block text-[11px] font-medium normal-case opacity-85">
                {shopRows.length} container{shopRows.length !== 1 ? "s" : ""}
              </span>
            </h3>
            {supplierGroups.map(({ name: supplierName, rows: supplierRows }) => (
              <div key={supplierName} className="space-y-2">
                {supplierGroups.length > 1 && (
                  <p className="px-1 text-center text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                    {supplierName} — {supplierRows.length}
                  </p>
                )}
                <ErpMobileRecordList>
                  {supplierRows.map((r) => (
                    <ErpMobileRecordCard
                      key={r.id}
                      data-testid={"git-truck-card-" + r.id}
                      title={<span className="font-mono">{r.containerNumber}</span>}
                      subtitle={r.supplierCode ?? supplierName}
                      badges={
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                            (STATUS_BADGE_MAP as Record<string, string>)[r.status] ?? "bg-muted text-foreground"
                          )}
                        >
                          {r.status}
                        </span>
                      }
                      fields={[
                        {
                          label: "Truck / Plate",
                          value: <span className="font-mono">{r.numberPlate ?? "—"}</span>,
                        },
                        { label: "Location", value: r.trackingLocation ?? "—" },
                        { label: "Agent", value: r.agent ?? "—" },
                        { label: "Transporter", value: r.transporter ?? "—" },
                      ]}
                    />
                  ))}
                </ErpMobileRecordList>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
