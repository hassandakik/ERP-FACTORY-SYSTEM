import { formatQuantity } from "@/lib/formatNumber";
// Extracted from ./CreateProformaV5Drawer.tsx to keep that module under the source-size cap.
import { cn } from "@/lib/utils";
import { useCreateProformaV5DrawerState } from "./useCreateProformaV5DrawerState";
import { formatUsd } from "@/lib/moneyDisplay";
import { CreateProformaV5DrawerSectionContent } from "./CreateProformaV5DrawerSectionContent";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function CreateProformaV5DrawerSection({
  errors,
  handleQtyChange,
  handleQtyKeyDown,
  kgPrices,
  map,
  n,
  pricingModes,
  qtyRefs,
  quantities,
  sellingPrices,
  sendToLoading,
  setKgPrices,
  setPricingModes,
  setSellingPrices,
  totalExpected,
  totalKg,
  totalQty,
  totalValue,
  visibleRows,
  visibleTotalBalance,
}: Pick<
  ReturnType<typeof useCreateProformaV5DrawerState>,
  | "errors"
  | "handleQtyChange"
  | "handleQtyKeyDown"
  | "kgPrices"
  | "map"
  | "n"
  | "pricingModes"
  | "qtyRefs"
  | "quantities"
  | "sellingPrices"
  | "sendToLoading"
  | "setKgPrices"
  | "setPricingModes"
  | "setSellingPrices"
  | "totalExpected"
  | "totalKg"
  | "totalQty"
  | "totalValue"
  | "visibleRows"
  | "visibleTotalBalance"
>) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="mx-3 hidden min-w-0 overflow-x-auto rounded-b-xl border border-t-0 bg-card shadow-sm md:block phone-land:hidden sm:mx-5">
      <MobileCardsTable className="w-full min-w-[1120px] table-fixed border-collapse text-sm">
        {renderColgroup(sendToLoading, n)}
        <ProductSection sendToLoading={sendToLoading} n={n} />
        <CreateProformaV5DrawerSectionContent
          errors={errors}
          handleQtyChange={handleQtyChange}
          handleQtyKeyDown={handleQtyKeyDown}
          kgPrices={kgPrices}
          map={map}
          n={n}
          pricingModes={pricingModes}
          qtyRefs={qtyRefs}
          quantities={quantities}
          sellingPrices={sellingPrices}
          sendToLoading={sendToLoading}
          setKgPrices={setKgPrices}
          setPricingModes={setPricingModes}
          setSellingPrices={setSellingPrices}
          visibleRows={visibleRows}
        />
        <tfoot>
          <tr className="sticky bottom-0 z-20 border-t-2 bg-muted text-xs font-semibold">
            <td className="sticky start-0 z-10 border-e bg-muted px-4 py-3">
              <span className="text-foreground">{t("factory-sales.totals")}</span>
              <span className="ms-1.5 font-normal text-muted-foreground">
                {tNode("factory-sales.products", { count: visibleRows.length })}
              </span>
            </td>
            <td className="border-e px-3 py-3 text-xs text-muted-foreground">{t("factory-sales.total")}</td>
            <td className="border-e px-2 py-3 text-center font-mono tabular-nums">
              {formatQuantity(visibleRows.reduce((sum, row) => sum + (row.currentStock ?? 0), 0))}
            </td>
            <td
              className={cn(
                "border-e px-2 py-3 text-center font-mono tabular-nums",
                visibleTotalBalance < 0
                  ? "text-destructive"
                  : visibleTotalBalance > 0
                    ? "text-success-soft-foreground"
                    : "text-muted-foreground"
              )}
            >
              {visibleTotalBalance > 0 ? `+${visibleTotalBalance}` : visibleTotalBalance}
            </td>
            <td className="border-e px-2 py-3 text-center font-mono tabular-nums text-foreground">
              {totalQty > 0 ? totalQty : <span className="text-muted-foreground/40">—</span>}
            </td>
            <td className="border-e px-2 py-3 text-center font-mono tabular-nums text-muted-foreground">
              {totalKg > 0 ? (
                <span className="text-foreground">
                  {tNode("factory-sales.kg2", { totalKg: formatNumber(totalKg, { maximumFractionDigits: 1 }) })}
                </span>
              ) : (
                <span className="text-muted-foreground/40">—</span>
              )}
            </td>
            {sendToLoading && n > 0 && (
              <td className="border-e px-2 py-3 text-center font-mono tabular-nums text-warning-soft-foreground">
                {totalExpected > 0 ? totalExpected : <span className="text-muted-foreground/40">—</span>}
              </td>
            )}
            <td className="px-2 py-3 text-center font-mono tabular-nums text-foreground">
              {totalValue > 0 ? formatUsd(totalValue, 2) : <span className="text-muted-foreground/40">—</span>}
            </td>
          </tr>
        </tfoot>
      </MobileCardsTable>
    </div>
  );
}

function renderColgroup(sendToLoading: boolean, n: number) {
  return (
    <colgroup>
      {sendToLoading && n > 0 ? (
        <>
          <col style={{ width: "20%" }} />
          <col style={{ width: "9%" }} />
          <col style={{ width: "10%" }} />
          <col style={{ width: "13%" }} />
          <col style={{ width: "11%" }} />
          <col style={{ width: "9%" }} />
          <col style={{ width: "12%" }} />
          <col style={{ width: "16%" }} />
        </>
      ) : (
        <>
          <col style={{ width: "22%" }} />
          <col style={{ width: "10%" }} />
          <col style={{ width: "11%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "13%" }} />
          <col style={{ width: "11%" }} />
          <col style={{ width: "19%" }} />
        </>
      )}
    </colgroup>
  );
}

function ProductSection({ sendToLoading, n }: { sendToLoading: boolean; n: number }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <thead>
      <tr className="sticky top-0 z-30 bg-muted text-foreground">
        <th className="sticky start-0 z-20 border-b border-e bg-muted px-4 py-3 text-start text-xs font-semibold">
          {t("factory-sales.product")}
        </th>
        <th className="border-b border-e px-3 py-3 text-start text-xs font-semibold">{t("factory-sales.code")}</th>
        <th className="border-b border-e px-2 py-3 text-center text-xs font-semibold whitespace-nowrap">
          {t("factory-sales.currentStock")}
        </th>
        <th className="border-b border-e px-2 py-3 text-center text-xs font-semibold whitespace-nowrap">
          {t("factory-sales.availableBalance")}
        </th>
        <th className="border-b border-e px-2 py-3 text-center text-xs font-semibold whitespace-nowrap">
          {t("factory-sales.qtyContainer")}
        </th>
        <th className="border-b border-e px-2 py-3 text-center text-xs font-semibold whitespace-nowrap text-muted-foreground">
          {t("factory-sales.totalKg2")}
        </th>
        {sendToLoading && n > 0 && (
          <th className="border-b border-e px-2 py-3 text-center text-xs font-semibold whitespace-nowrap text-warning-soft-foreground">
            {tNode("factory-sales.expectedTotal", { n })}
          </th>
        )}
        <th className="border-b px-2 py-3 text-center text-xs font-semibold whitespace-nowrap">
          {t("factory-sales.price")}
        </th>
      </tr>
    </thead>
  );
}
