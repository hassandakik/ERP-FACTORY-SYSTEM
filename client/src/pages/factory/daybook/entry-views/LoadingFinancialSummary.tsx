// Extracted from ./LoadingCreatedView.tsx
import { ViewUsd } from "@/components/ViewUsd";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function LoadingFinancialSummary({
  grandTotal,
  subtotalBales,
  freightAmount,
}: {
  grandTotal: number;
  subtotalBales: number;
  freightAmount: number;
}) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  if (!(grandTotal > 0 || freightAmount > 0)) return null;
  return (
    <div className="rounded-md border overflow-x-auto">
      <MobileCardsTable className="w-full text-sm">
        <tbody>
          {subtotalBales > 0 && (
            <tr className="border-b">
              <td className="px-3 py-2 text-muted-foreground">{t("factory-books.subtotalBales")}</td>
              <td className="px-3 py-2 text-end font-mono font-medium">
                <ViewUsd value={subtotalBales} precision={[0, 2]} />
              </td>
            </tr>
          )}
          {freightAmount > 0 && (
            <tr className="border-b">
              <td className="px-3 py-2 text-muted-foreground">{t("factory-books.freight")}</td>
              <td className="px-3 py-2 text-end font-mono font-medium">
                <ViewUsd value={freightAmount} precision={[0, 2]} />
              </td>
            </tr>
          )}
          {grandTotal > 0 && (
            <tr className="bg-muted/50 font-bold">
              <td className="px-3 py-2">{t("factory-books.grandTotal")}</td>
              <td className="px-3 py-2 text-end font-mono">
                <ViewUsd value={grandTotal} precision={[0, 2]} />
              </td>
            </tr>
          )}
        </tbody>
      </MobileCardsTable>
    </div>
  );
}
