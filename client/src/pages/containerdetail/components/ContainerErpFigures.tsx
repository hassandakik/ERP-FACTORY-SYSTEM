import { DollarSign, FileText, Layers, Package } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { SURFACE_CLASS } from "@/components/pageLook";
import { containersCatalog } from "@/i18n/catalog/containers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cn } from "@/lib/utils";
import type { ContainerDetailErpViewModel, ContainerErpView } from "./ContainerDetailErpViewModel";

/** What the container's items and charges cost, how many bales it holds, and the total. */
export function ContainerErpFigures({ m, v }: { m: ContainerDetailErpViewModel; v: ContainerErpView }) {
  const { t, tNode } = useModuleTranslation(containersCatalog);
  const itemCount = v.pos.reduce((sum: number, po) => sum + po.items.length, 0);
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="container-figures">
      <StatCard
        filled
        icon={Package}
        title={t("containers.itemsTotalCard")}
        value={<span data-testid="text-items-total">{m.formatAmount(v.itemsTotal)}</span>}
      />
      <StatCard
        filled
        tone="warning"
        icon={FileText}
        title={t("containers.charges")}
        value={m.formatAmount(v.chargesTotal)}
      />
      <StatCard
        filled
        tone="info"
        icon={Layers}
        title={t("containers.bales")}
        value={v.fmtQty(v.totalBales)}
        hint={
          <>
            {itemCount} {tNode("containers.itemsPoS", { count: v.pos.length })}
          </>
        }
      />
      <StatCard
        filled
        tone="success"
        icon={DollarSign}
        title={t("containers.grandTotalCard")}
        value={<span data-testid="text-grand-total">{m.formatAmount(v.grandTotal)}</span>}
        hint={
          v.totalBales > 0
            ? t("containers.perBaleCost", { amount: m.formatAmount(v.grandTotal / v.totalBales) })
            : undefined
        }
      />
    </div>
  );
}

/** Shown beside the purchase orders when the container has no charges of its own. */
export function NoContainerCharges() {
  const { t } = useModuleTranslation(containersCatalog);
  return (
    <div className={cn(SURFACE_CLASS, "p-4")}>
      <p className="text-sm font-semibold">{t("containers.charges")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t("containers.noCharges")}</p>
    </div>
  );
}
