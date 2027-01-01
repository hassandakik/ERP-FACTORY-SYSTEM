import type { RefSacNetPositionDisclosure } from "@shared/factoryRefSacReports";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";
import { formatUsd } from "@/lib/moneyDisplay";

export function RefSacNetPositionDisclosureCard({ stock }: { stock?: RefSacNetPositionDisclosure }) {
  const { t, tNode } = useModuleTranslation(factoryBooksCatalog);
  if (!stock) return null;
  if (stock.basis === "historical-unavailable")
    return (
      <div role="status" className="rounded-md border p-3 text-sm text-muted-foreground">
        {t("factory-books.independentMasterBaleRef")}
      </div>
    );
  return (
    <section
      className="space-y-2 rounded-lg border bg-card p-4"
      aria-label={t("factory-books.independentStockValuation")}
    >
      <h3 className="font-semibold">{t("factory-books.independentMasterBaleRef2")}</h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div>
          <p className="text-xs text-muted-foreground">{t("factory-books.remainingMasterKg")}</p>
          <strong>{stock.remainingKg}</strong>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{t("factory-books.availableSackKg")}</p>
          <strong>{stock.availableKg}</strong>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{t("factory-books.physicalStockKg")}</p>
          <strong>{stock.physicalKg}</strong>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{t("factory-books.knownSellingValueUsd")}</p>
          <strong>{formatUsd(stock.availableSellingUsd)}</strong>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {tNode("factory-books.masterRemainderAndAll", {
          value:
            stock.includedSellingUsd !== "0.00"
              ? t("factory-books.isAlreadyIncludedIn", { includedSellingUsd: formatUsd(stock.includedSellingUsd) })
              : t("factory-books.noIndependentStockValue"),
          value2: stock.nonUsdAvailableCount > 0 && t("factory-books.nonUsdPricesAre"),
        })}
      </p>
    </section>
  );
}
