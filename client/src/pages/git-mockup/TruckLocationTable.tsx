// Extracted from ./TabTruckLocation.tsx
import { Warehouse } from "lucide-react";
import { cn } from "@/lib/utils";
import { truckSuppliedBy } from "./gitTruckHeaders";
import { STATUS_BADGE as STATUS_BADGE_MAP } from "./types";
import type { useTabTruckLocationModel } from "./TabTruckLocationModel";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

/** Column headings with their filters. */
function TruckLocationHeadings({ m }: { m: ReturnType<typeof useTabTruckLocationModel> }) {
  return (
    <thead>
      <tr className="border-b border-border bg-slate-100/80 text-[11px] font-bold uppercase tracking-wider text-muted-foreground dark:bg-card">
        <th className="px-3 py-3 text-center">{m.columnMenus.render("container", "desktop")}</th>
        <th className="px-3 py-3 text-center">{m.columnMenus.render("supplier", "desktop")}</th>
        <th className="px-3 py-3 text-center">{m.columnMenus.render("plate", "desktop")}</th>
        <th className="px-3 py-3 text-center">{m.columnMenus.render("location", "desktop")}</th>
        <th className="px-3 py-3 text-center">{m.columnMenus.render("agent", "desktop")}</th>
        <th className="px-3 py-3 text-center">{m.columnMenus.render("transporter", "desktop")}</th>
        <th className="px-3 py-3 text-center">{m.columnMenus.render("status", "desktop")}</th>
      </tr>
    </thead>
  );
}

export function TruckLocationTable({ m }: { m: ReturnType<typeof useTabTruckLocationModel> }) {
  const { tNode } = useModuleTranslation(gitMockupCatalog);
  return (
    <div
      className="overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm"
      data-testid="git-trucks-table"
    >
      <div className="w-full overflow-x-auto">
        <MobileCardsTable className="w-full min-w-[860px] border-collapse text-xs">
          <TruckLocationHeadings m={m} />
          <tbody>
            {m.visibleGroups.flatMap(({ shop, count, supplierGroups }, shopIndex) => {
              const shopHeader = (
                <tr key={"shop-" + shop}>
                  <td colSpan={7} className="px-1.5 py-1.5">
                    <div
                      className={cn(
                        "relative flex min-h-10 items-center rounded-lg border px-3 py-2 text-white shadow-sm",
                        shopIndex % 2 === 0 ? "border-violet-500/40 bg-blue-800  " : "border-blue-500/40 bg-blue-800  "
                      )}
                    >
                      <Warehouse className="absolute start-3 h-4 w-4 opacity-85" aria-hidden="true" />
                      <span className="mx-auto px-5 text-center text-sm font-extrabold uppercase tracking-wide">
                        {shop}
                      </span>
                      <span className="absolute end-3 hidden rounded-full border border-white/30 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold sm:inline-flex">
                        {tNode("git-mockup.containers3", { count: Number(count), count2: count })}
                      </span>
                    </div>
                  </td>
                </tr>
              );
              const supplierRows = supplierGroups.flatMap(({ name: supplierName, rows: supplierContainers }) => {
                const groupHeader =
                  supplierGroups.length > 1 ? (
                    <tr key={"supplier-" + shop + "-" + supplierName} className="border-y border-border/50 bg-muted/40">
                      <td
                        colSpan={7}
                        className="px-3 py-1.5 text-center text-[11px] font-bold uppercase tracking-widest text-muted-foreground"
                      >
                        {supplierName} — {supplierContainers.length}
                      </td>
                    </tr>
                  ) : null;
                const dataRows = supplierContainers.map((r) => (
                  <tr
                    key={r.id}
                    data-testid={"git-truck-row-" + r.id}
                    className="border-b border-border/50 transition-colors last:border-b-0 hover:bg-violet-50/70 dark:hover:bg-violet-500/10"
                  >
                    <td className="px-3 py-2 text-center font-mono font-semibold tracking-tight">
                      {r.containerNumber}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {truckSuppliedBy(r) ?? <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-2 text-center font-mono">
                      {r.numberPlate ?? <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {r.trackingLocation ?? <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {r.agent ?? <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {r.transporter ?? <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={cn(
                          "inline-flex min-w-12 justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          (STATUS_BADGE_MAP as Record<string, string>)[r.status] ?? "bg-muted text-foreground"
                        )}
                      >
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ));
                return groupHeader ? [groupHeader, ...dataRows] : dataRows;
              });
              return [shopHeader, ...supplierRows];
            })}
          </tbody>
        </MobileCardsTable>
      </div>
    </div>
  );
}
