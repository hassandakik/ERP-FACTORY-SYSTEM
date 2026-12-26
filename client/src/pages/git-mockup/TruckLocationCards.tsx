// Extracted from ./TabTruckLocation.tsx
import { cn } from "@/lib/utils";
import { truckSuppliedBy } from "./gitTruckHeaders";
import { STATUS_BADGE as STATUS_BADGE_MAP } from "./types";
import { ErpMobileRecordCard, ErpMobileRecordList } from "@/components/ui/erp-mobile-records";
import type { useTabTruckLocationModel } from "./TabTruckLocationModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

export function TruckLocationCards({ m }: { m: ReturnType<typeof useTabTruckLocationModel> }) {
  const { tNode, t } = useModuleTranslation(gitMockupCatalog);
  return (
    <div className="space-y-4" data-testid="git-trucks-cards">
      {m.visibleGroups.map(({ shop, count, supplierGroups }, shopIndex) => {
        return (
          <section key={shop} className="space-y-2" data-testid={"git-trucks-shop-" + shop}>
            <h3
              className={cn(
                "rounded-xl border px-3 py-3 text-center text-sm font-bold uppercase tracking-wide text-white shadow-sm",
                shopIndex % 2 === 0 ? "border-violet-500/40 bg-blue-800 " : "border-blue-500/40 bg-blue-800 "
              )}
            >
              <span className="block">{shop}</span>
              <span className="mt-1 block text-[11px] font-medium normal-case opacity-85">
                {tNode("git-mockup.containers3", { count: Number(count), count2: count })}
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
                      subtitle={truckSuppliedBy(r) ?? "—"}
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
                          label: t("git-mockup.truckPlate"),
                          value: <span className="font-mono">{r.numberPlate ?? "—"}</span>,
                        },
                        { label: t("git-mockup.location2"), value: r.trackingLocation ?? "—" },
                        { label: t("git-mockup.agent"), value: r.agent ?? "—" },
                        { label: t("git-mockup.transporter"), value: r.transporter ?? "—" },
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
