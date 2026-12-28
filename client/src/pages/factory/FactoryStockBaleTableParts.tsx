import { Pencil } from "lucide-react";
import type { WeightEditBale } from "@/components/BaleWeightEditDialog";
import { TableTotals } from "@/components/ui/table-totals";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { formatFixed } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";

export function StockBaleTableHead() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <thead>
      <tr className="bg-muted">
        <th className="text-start px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.referenceNo")}</th>
        <th className="text-start px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.baleCode")}</th>
        <th className="text-end px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.weightKg")}</th>
        <th className="text-start px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.productionDate")}</th>
        <th className="text-start px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.worker")}</th>
        <th className="text-center px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.status")}</th>
      </tr>
    </thead>
  );
}

export function StockBaleTotals({ bales }: { bales: readonly { weightKg: string }[] }) {
  if (bales.length === 0) return null;
  const weight = formatFixed(sumRows(bales, (bale) => bale.weightKg));
  return <TableTotals labelSpan={2} totals={[weight]} trailing={3} cellClassName="px-3 py-2 text-xs" />;
}

export function StockBaleWeightButton({
  bale,
  onCorrect,
}: {
  bale: { id: number; referenceNumber: string; weightKg: string };
  onCorrect: (bale: WeightEditBale) => void;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <button
      className="group flex items-center gap-1 ms-auto hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-xs"
      onClick={(e) => {
        e.stopPropagation();
        onCorrect({
          id: bale.id,
          referenceNumber: bale.referenceNumber,
          weightKg: bale.weightKg,
        });
      }}
      title={t("factory-setup.correctWeight")}
    >
      {parseFloat(bale.weightKg).toFixed(2)}
      <Pencil className="h-3 w-3 opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60 touch:opacity-60 shrink-0" />
    </button>
  );
}
