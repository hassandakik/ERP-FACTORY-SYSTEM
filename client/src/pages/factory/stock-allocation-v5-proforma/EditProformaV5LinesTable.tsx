// Extracted from ./EditProformaV5Drawer.tsx
import { NumericInput } from "@/components/ui/numeric-input";
import { AlertTriangle, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatUsd } from "@/lib/moneyDisplay";
import type { EditProformaV5DrawerModel } from "./EditProformaV5DrawerModel";
import { SrTh } from "../shared/proformaA11y";
import { formatNumber } from "@/lib/format/numbers";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export function EditProformaV5LinesTable({ m }: { m: EditProformaV5DrawerModel }) {
  const { t, tNode } = useModuleTranslation(factorySalesCatalog);
  return (
    <div className="mx-3 hidden min-w-0 overflow-x-auto rounded-b-xl border border-t-0 bg-card shadow-sm md:block phone-land:hidden sm:mx-5">
      <MobileCardsTable className="w-full min-w-[1120px] table-fixed border-collapse text-sm">
        <colgroup>
          <col style={{ width: "27%" }} />
          <col style={{ width: "10%" }} />
          <col style={{ width: "15%" }} />
          <col style={{ width: "13%" }} />
          <col style={{ width: "12%" }} />
          <col style={{ width: "19%" }} />
          <col style={{ width: "4%" }} />
        </colgroup>
        <ProductSection />
        <tbody>
          {m.visibleRows.map((row, idx) => {
            const rawVal = m.quantities[row.articleCode] ?? "";
            const parsed = parseInt(rawVal);
            const qty = isNaN(parsed) ? 0 : parsed;
            const shortage = qty > 0 && row.freeToPromise < 0;
            const p = m.map.get(row.articleCode);
            const w = parseFloat(p?.weightPerBaleKg || "0");
            const totalKgRow = qty > 0 && w > 0 ? qty * w : null;
            const hasExistingLine = !!m.proformaQuery.data?.lines.find((l) => l.articleCode === row.articleCode);

            const renderAlertTriangle = () => (
              <td
                className={cn(
                  "border-e px-2 py-2.5 text-center font-mono tabular-nums text-xs font-semibold",
                  row.freeToPromise < 0
                    ? "text-destructive"
                    : row.freeToPromise === 0
                      ? "text-muted-foreground"
                      : "text-success-soft-foreground"
                )}
              >
                {row.freeToPromise < 0 && <AlertTriangle className="inline h-3 w-3 me-0.5 mb-0.5" />}
                {row.freeToPromise > 0 ? "+" : ""}
                {row.freeToPromise.toLocaleString()}
              </td>
            );
            return (
              <tr
                key={row.articleCode}
                className={cn(
                  "border-b transition-colors",
                  idx % 2 === 0 ? "bg-card" : "bg-muted/25",
                  qty > 0 && "bg-violet-500/[0.06]"
                )}
                data-testid={`row-v5-edit-${row.articleCode}`}
              >
                <td className="sticky start-0 z-10 border-e bg-inherit px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    {hasExistingLine && qty > 0 && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-violet-500"
                        title={t("factory-sales.lineExistsInProforma")}
                      />
                    )}
                    <span className="block truncate text-xs font-semibold sm:text-sm" title={row.productName}>
                      {row.productName}
                    </span>
                  </div>
                </td>
                <td className="border-e px-3 py-2.5 font-mono text-xs text-muted-foreground" title={row.articleCode}>
                  {row.articleCode}
                </td>
                {renderAlertTriangle()}

                <td className="border-e px-2 py-2.5">
                  <div className="flex flex-col gap-0.5 items-center">
                    <NumericInput
                      ref={(el) => {
                        m.qtyRefs.current[idx] = el;
                      }}
                      min={0}
                      value={rawVal}
                      onChange={(e) => m.setQuantities((prev) => ({ ...prev, [row.articleCode]: e.target.value }))}
                      onFocus={(e) => e.target.select()}
                      onKeyDown={(e) => m.handleQtyKeyDown(e, idx)}
                      placeholder="0"
                      className={cn(
                        "h-7 text-center text-xs tabular-nums w-full",
                        shortage && "border-warning bg-amber-50/30 dark:bg-amber-950/20"
                      )}
                      data-testid={`input-edit-v5-qty-${row.articleCode}`}
                    />
                    {shortage && (
                      <span className="text-[11px] text-warning-soft-foreground flex items-center gap-0.5 whitespace-nowrap">
                        <AlertTriangle className="h-2.5 w-2.5" />
                        {t("factory-sales.lowStock")}
                      </span>
                    )}
                  </div>
                </td>

                <td className="border-e px-2 py-2.5 text-center text-xs text-muted-foreground tabular-nums">
                  {totalKgRow != null ? (
                    <span className="text-foreground font-medium">
                      {tNode("factory-sales.kg4", {
                        totalKgRow: formatNumber(totalKgRow, { maximumFractionDigits: 1 }),
                      })}
                    </span>
                  ) : (
                    <span className="text-muted-foreground/40">—</span>
                  )}
                </td>

                <td className="px-2 py-2.5">
                  {(() => {
                    const mode = m.pricingModes[row.articleCode] ?? "per_bale";
                    return (
                      <div className="flex items-center gap-1">
                        <div className="flex rounded-sm border shrink-0 overflow-hidden text-[11px] font-semibold">
                          <button
                            className={cn(
                              "px-1.5 py-0.5 transition-colors",
                              mode === "per_bale"
                                ? "bg-primary text-primary-foreground"
                                : "text-muted-foreground hover:bg-muted"
                            )}
                            onClick={() => m.setPricingModes((prev) => ({ ...prev, [row.articleCode]: "per_bale" }))}
                            data-testid={`button-edit-v5-mode-bale-${row.articleCode}`}
                            title={t("factory-sales.pricePerBale3")}
                          >
                            /bale
                          </button>
                          <button
                            className={cn(
                              "px-1.5 py-0.5 transition-colors",
                              mode === "per_kg"
                                ? "bg-primary text-primary-foreground"
                                : "text-muted-foreground hover:bg-muted"
                            )}
                            onClick={() => m.setPricingModes((prev) => ({ ...prev, [row.articleCode]: "per_kg" }))}
                            data-testid={`button-edit-v5-mode-kg-${row.articleCode}`}
                            title={t("factory-sales.pricePerKg")}
                          >
                            /kg
                          </button>
                        </div>
                        {mode === "per_kg" ? (
                          <NumericInput
                            min={0}
                            step="0.001"
                            value={m.kgPrices[row.articleCode] ?? ""}
                            onChange={(e) => m.setKgPrices((prev) => ({ ...prev, [row.articleCode]: e.target.value }))}
                            onFocus={(e) => e.target.select()}
                            placeholder="0.000"
                            className="h-7 text-end text-xs tabular-nums w-full"
                            data-testid={`input-edit-v5-kgprice-${row.articleCode}`}
                          />
                        ) : (
                          <NumericInput
                            min={0}
                            value={m.prices[row.articleCode] ?? ""}
                            onChange={(e) => m.setPrices((prev) => ({ ...prev, [row.articleCode]: e.target.value }))}
                            onFocus={(e) => e.target.select()}
                            placeholder="0.00"
                            className="h-7 text-end text-xs tabular-nums w-full"
                            data-testid={`input-edit-v5-price-${row.articleCode}`}
                          />
                        )}
                      </div>
                    );
                  })()}
                </td>

                <td className="px-1 py-1 text-center">
                  {hasExistingLine && qty > 0 && (
                    <button
                      className="text-muted-foreground/40 hover:text-destructive transition-colors"
                      title={t("factory-sales.removeLineSetQty")}
                      onClick={() => m.setQuantities((prev) => ({ ...prev, [row.articleCode]: "0" }))}
                      data-testid={`button-edit-v5-clear-${row.articleCode}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="sticky bottom-0 z-20 border-t-2 bg-muted text-xs font-semibold">
            <td className="sticky start-0 z-10 border-e bg-muted px-4 py-3">
              <span className="text-foreground">{t("factory-sales.totals")}</span>
              <span className="ms-1.5 font-normal text-muted-foreground">
                {tNode("factory-sales.visibleProducts", { count: m.visibleRows.length })}
              </span>
            </td>
            <td className="border-e px-3 py-3 text-xs text-muted-foreground">{t("factory-sales.total")}</td>
            <td
              className={cn(
                "border-e px-2 py-3 text-center font-mono tabular-nums",
                m.visibleTotalBalance < 0
                  ? "text-destructive"
                  : m.visibleTotalBalance > 0
                    ? "text-success-soft-foreground"
                    : "text-muted-foreground"
              )}
            >
              {m.visibleTotalBalance > 0 ? `+${m.visibleTotalBalance}` : m.visibleTotalBalance}
            </td>
            <td className="border-e px-2 py-3 text-center font-mono tabular-nums text-foreground">
              {m.totalQty > 0 ? m.totalQty : <span className="text-muted-foreground/40">—</span>}
            </td>
            <td className="border-e px-2 py-3 text-center font-mono tabular-nums text-muted-foreground">
              {m.totalKg > 0 ? (
                <span className="text-foreground">
                  {tNode("factory-sales.kg2", { totalKg: formatNumber(m.totalKg, { maximumFractionDigits: 1 }) })}
                </span>
              ) : (
                <span className="text-muted-foreground/40">—</span>
              )}
            </td>
            <td className="px-2 py-3 text-center font-mono tabular-nums text-foreground" colSpan={2}>
              {m.totalValue > 0 ? formatUsd(m.totalValue, 2) : <span className="text-muted-foreground/40">—</span>}
            </td>
          </tr>
        </tfoot>
      </MobileCardsTable>
    </div>
  );
}

function ProductSection() {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <thead>
      <tr className="sticky top-0 z-30 bg-muted text-foreground">
        <th className="sticky start-0 z-20 border-b border-e bg-muted px-4 py-3 text-start text-xs font-semibold">
          {t("factory-sales.product")}
        </th>
        <th className="border-b border-e px-3 py-3 text-start text-xs font-semibold">{t("factory-sales.code")}</th>
        <th className="border-b border-e px-2 py-3 text-center text-xs font-semibold whitespace-nowrap">
          {t("factory-sales.availableBalance")}
        </th>
        <th className="border-b border-e px-2 py-3 text-center text-xs font-semibold whitespace-nowrap">
          {t("factory-sales.qtyContainer")}
        </th>
        <th className="border-b border-e px-2 py-3 text-center text-xs font-semibold whitespace-nowrap text-muted-foreground">
          {t("factory-sales.totalKg2")}
        </th>
        <th className="border-b px-2 py-3 text-center text-xs font-semibold whitespace-nowrap">
          {t("factory-sales.price")}
        </th>
        <SrTh className="border-b px-2 py-3 text-center text-xs font-semibold" label={t("factory-sales.actions")} />
      </tr>
    </thead>
  );
}
