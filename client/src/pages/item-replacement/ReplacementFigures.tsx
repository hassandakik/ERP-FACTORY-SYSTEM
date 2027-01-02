import { ArrowLeftRight, Package, ShoppingCart } from "lucide-react";
import { StatCard } from "@/components/StatCard";
import { itemReplacementCatalog } from "@/i18n/catalog/item-replacement";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { sumRows } from "@/lib/sumRows";
import { displayQty, type ReplacementCandidate } from "./POSItemReplacementTypes";

/** How many sales hold the wrong item, how many bales they sold, and how many are being replaced. */
export function ReplacementFigures({
  rows,
  toReplace,
  vouchers,
}: {
  rows: readonly ReplacementCandidate[];
  toReplace: number;
  vouchers: number;
}) {
  const { t } = useModuleTranslation(itemReplacementCatalog);
  if (rows.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3" data-testid="replacement-figures">
      <StatCard filled icon={ShoppingCart} title={t("item-replacement.matchingSalesCount")} value={rows.length} />
      <StatCard
        filled
        tone="info"
        icon={Package}
        title={t("item-replacement.balesSold")}
        value={displayQty(sumRows(rows, (row) => row.quantity))}
      />
      <StatCard
        filled
        tone="warning"
        icon={ArrowLeftRight}
        title={t("item-replacement.toReplace")}
        value={displayQty(toReplace)}
        hint={vouchers > 0 ? t("item-replacement.onSales", { count: vouchers }) : undefined}
      />
    </div>
  );
}
