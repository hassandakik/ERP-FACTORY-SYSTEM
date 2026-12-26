import { useQuery } from "@tanstack/react-query";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { inventoryRepairCatalog, inventoryRepairText } from "@/i18n/catalog/inventory-repair";

interface FinancialImpact {
  rawMaterialDifference: number;
  currentBalanceOnTableAsset?: number;
  projectedBalanceOnTableAsset?: number;
  balanceOnTableDifference?: number;
  otherLedgerEffect: number;
  otherNetPositionEffect?: number;
  totalNetPositionEffect?: number;
  currentNetPosition: number | null;
  projectedNetPosition: number | null;
}

interface Preview {
  financialImpact?: FinancialImpact;
}

const QUERY_KEY = ["/api/factory/raw-stock/recalc/historical-replay"] as const;

function money(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return inventoryRepairText("inventory-repair.unavailable");
  const sign = value < 0 ? "-" : "";
  return `${sign}$${formatNumber(Math.abs(value), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function HistoricalReplayNetEffectPanel() {
  const { t, tNode } = useModuleTranslation(inventoryRepairCatalog);
  const { data } = useQuery<Preview>({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const response = await fetch(QUERY_KEY[0], { credentials: "same-origin" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || t("inventory-repair.failedToLoadReplay"));
      return payload;
    },
    retry: false,
  });

  const impact = data?.financialImpact;
  if (!impact || impact.balanceOnTableDifference == null) return null;

  const totalEffect =
    impact.totalNetPositionEffect ?? impact.rawMaterialDifference + (impact.otherNetPositionEffect ?? 0);

  return (
    <div className="mb-5 rounded-xl border bg-card p-4 shadow-xs">
      <div className="mb-3">
        <div className="font-semibold">{t("inventory-repair.whyProjectedNet")}</div>
        <p className="text-xs text-muted-foreground">{t("inventory-repair.replayChangeTwoNon")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border bg-muted/20 p-3">
          <div className="text-xs text-muted-foreground">{t("inventory-repair.rawMaterialEffect")}</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{money(impact.rawMaterialDifference)}</div>
        </div>
        <div className="rounded-lg border bg-muted/20 p-3">
          <div className="text-xs text-muted-foreground">{t("inventory-repair.balanceTableEffect")}</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{money(impact.balanceOnTableDifference)}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            {money(impact.currentBalanceOnTableAsset)} → {money(impact.projectedBalanceOnTableAsset)}
          </div>
        </div>
        <div className="rounded-lg border bg-muted/20 p-3">
          <div className="text-xs text-muted-foreground">{t("inventory-repair.totalNetPosition")}</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{money(totalEffect)}</div>
        </div>
        <div className="rounded-lg border bg-muted/20 p-3">
          <div className="text-xs text-muted-foreground">{t("inventory-repair.projectedNetPosition")}</div>
          <div className="mt-1 text-lg font-bold tabular-nums">{money(impact.projectedNetPosition)}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            {tNode("inventory-repair.currentLedgerEffect", {
              money: money(impact.currentNetPosition),
              money2: money(impact.otherLedgerEffect),
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
