import { SURFACE_CLASS } from "@/components/pageLook";
import { formatFixed } from "@/lib/format";
// Extracted from ./SupplierProfitCheckSetup.tsx to keep that module under the source-size cap.
import type { Dispatch, SetStateAction } from "react";
import {
  AlertTriangle,
  CheckCircle,
  CircleDollarSign,
  Container,
  Hash,
  Loader2,
  ShoppingCart,
  TrendingUp,
  Truck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NumericInput } from "@/components/ui/numeric-input";
import { StatCard } from "@/components/StatCard";

import type { useSupplierProfitCheckModel } from "./useSupplierProfitCheckModel";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { supplierprofitcheckCatalog } from "@/i18n/catalog/supplierprofitcheck";

export type ProfitModel = ReturnType<typeof useSupplierProfitCheckModel>;

export function OtwContainerPicker({ model }: { model: ProfitModel }) {
  const { t, tNode } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
      <div className="flex items-center gap-2">
        <Container className="w-3.5 h-3.5 text-brand-soft-foreground" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          {t("supplierprofitcheck.otwContainers")}
        </span>
        {model.otwContainerIds.length > 0 && (
          <Badge className="text-[11px] px-1.5 py-0 h-4">
            {tNode("supplierprofitcheck.selected", { count: model.otwContainerIds.length })}
          </Badge>
        )}
        {model.otwContainerIds.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 text-xs px-2 ms-auto"
            onClick={() => model.setOtwContainerIds([])}
          >
            {t("supplierprofitcheck.clear")}
          </Button>
        )}
      </div>
      {!model.supplierId ? (
        <p className="text-xs text-muted-foreground italic">{t("supplierprofitcheck.selectSupplierFirst")}</p>
      ) : model.isLoadingOtw ? (
        <LoadingContainersSection />
      ) : model.otwContainers.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">{t("supplierprofitcheck.noOtwContainersFound")}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {model.otwContainers.map((container) => {
            const selected = model.otwContainerIds.includes(container.id);
            const itemCount = Number(container.loaded_items_count) || 0;
            return (
              <label
                key={container.id}
                className={`flex items-center gap-2 rounded-md border px-3 py-2 cursor-pointer text-xs hover-elevate transition-colors ${selected ? "border-brand/60 bg-brand/10" : "bg-background"}`}
                data-testid={`container-checkbox-${container.id}`}
              >
                <Checkbox
                  checked={selected}
                  onCheckedChange={(checked) =>
                    model.setOtwContainerIds((previous) =>
                      checked ? [...previous, container.id] : previous.filter((id) => id !== container.id)
                    )
                  }
                />
                <div>
                  <div className="font-mono font-semibold">{container.container_number}</div>
                  <div className="text-muted-foreground text-[11px]">
                    {itemCount > 0
                      ? t("supplierprofitcheck.items", { itemCount: String(itemCount) })
                      : t("supplierprofitcheck.noItemsLoaded")}
                    {container.eta ? ` ${t("supplierprofitcheck.eta", { eta: String(container.eta) })}` : ""}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      )}
      {model.otwContainerIds.length === 0 && model.otwContainers.length > 0 && (
        <p className="text-xs text-warning-soft-foreground">
          <AlertTriangle className="w-3 h-3 inline me-1" />
          {t("supplierprofitcheck.selectLeastOne")}
        </p>
      )}
    </div>
  );
}

function LoadingContainersSection() {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <div className="flex items-center gap-2 py-2">
      <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
      <span className="text-xs text-muted-foreground">{t("supplierprofitcheck.loadingContainers")}</span>
    </div>
  );
}

/** One charge with its amount. */
function LandingChargeField({
  input,
}: {
  input: { label: string; value: string; set: Dispatch<SetStateAction<string>>; id: string };
}) {
  return (
    <div className="space-y-1 w-32">
      <label className="text-[11px] text-muted-foreground font-medium">{input.label}</label>
      <div className="relative">
        <span className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-xs font-medium">$</span>
        <NumericInput
          min="0"
          placeholder="0"
          value={input.value}
          onChange={(event) => input.set(event.target.value)}
          className="h-8 ps-6 text-end font-mono"
          data-testid={input.id}
        />
      </div>
    </div>
  );
}

export function LandingCharges({ model }: { model: ProfitModel }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const inputs = [
    { label: t("supplierprofitcheck.freight"), value: model.freight, set: model.setFreight, id: "input-freight" },
    { label: t("supplierprofitcheck.duties"), value: model.duties, set: model.setDuties, id: "input-duties" },
    {
      label: t("supplierprofitcheck.transportation"),
      value: model.otherCharges,
      set: model.setOtherCharges,
      id: "input-other-charges",
    },
    {
      label: t("supplierprofitcheck.surcharge"),
      value: model.surcharge,
      set: model.setSurcharge,
      id: "input-surcharge",
    },
  ];
  return (
    <div className={`${SURFACE_CLASS} p-4`}>
      <div className="flex flex-wrap items-center gap-5">
        <LandingChargesSection />
        <div className="flex flex-wrap gap-3 flex-1">
          {inputs.map((input) => (
            <LandingChargeField key={input.id} input={input} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[
            {
              label: t("supplierprofitcheck.totalExtra"),
              value: formatDisplayUsd(model.totalExtraCharges, 2),
              highlight: false,
            },
            { label: t("supplierprofitcheck.totalBales"), value: model.totalBales.toLocaleString(), highlight: false },
            {
              label: t("supplierprofitcheck.extraBale"),
              value: formatDisplayUsd(model.extraCostPerBale, 2),
              highlight: true,
            },
          ].map((metric) => (
            <div
              key={metric.label}
              className={`rounded-lg px-3 py-1.5 text-center ${metric.highlight ? "bg-warning-soft border border-warning-soft-border" : "bg-background border"}`}
            >
              <div className="text-[11px] text-muted-foreground font-medium uppercase tracking-wide">
                {metric.label}
              </div>
              <div
                className={`text-sm font-bold tabular-nums ${metric.highlight ? "text-warning-soft-foreground" : ""}`}
              >
                {metric.value}
              </div>
            </div>
          ))}
          {model.totalBales === 0 && (
            <Badge className="bg-warning-soft text-warning-soft-foreground border border-warning-soft-border gap-1">
              <AlertTriangle className="w-3 h-3" /> {t("supplierprofitcheck.enterQtySeeExtra")}
            </Badge>
          )}
        </div>
      </div>
    </div>
  );
}

function LandingChargesSection() {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  return (
    <div className="flex items-center gap-2 shrink-0">
      <div className="p-1.5 rounded-lg bg-warning-soft">
        <Truck className="w-3.5 h-3.5 text-warning-soft-foreground" />
      </div>
      <span className="text-sm font-semibold">{t("supplierprofitcheck.landingCharges")}</span>
    </div>
  );
}

export function ProfitSummary({ model }: { model: ProfitModel }) {
  const { t } = useModuleTranslation(supplierprofitcheckCatalog);
  const formatDisplayUsd = useDisplayUsdFormatter();
  const summary = model.summary;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          filled
          icon={Hash}
          tone="primary"
          title={t("supplierprofitcheck.itemsSelected")}
          value={String(summary.selectedCount)}
          hint={t("supplierprofitcheck.of", { totalItems: String(summary.totalItems) })}
          data-testid="card-stat-items"
        />
        <StatCard
          filled
          icon={ShoppingCart}
          tone="info"
          title={t("supplierprofitcheck.balesToOrder")}
          value={summary.totalQty.toLocaleString()}
          data-testid="card-stat-total-qty"
        />
        <StatCard
          filled
          icon={CircleDollarSign}
          tone="warning"
          title={t("supplierprofitcheck.landingCostTotal")}
          value={formatDisplayUsd(summary.totalLandingCost, 2)}
          data-testid="card-stat-total-landing-cost"
        />
        <StatCard
          filled
          icon={TrendingUp}
          tone={summary.totalCostProfit >= 0 ? "success" : "destructive"}
          title={t("supplierprofitcheck.expectedProfit")}
          value={`${summary.totalCostProfit < 0 ? "-" : ""}${formatDisplayUsd(Math.abs(summary.totalCostProfit), 2)}`}
          hint={summary.costProfitPct != null ? `${formatFixed(Math.abs(summary.costProfitPct), 1)}%` : undefined}
          data-testid="card-stat-cost-profit"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1">
        <span className="text-xs font-semibold text-muted-foreground">{t("supplierprofitcheck.issues")}</span>
        {summary.losingCount > 0 && (
          <Issue dot="bg-destructive" count={summary.losingCount} label={t("supplierprofitcheck.costLosing")} />
        )}
        {summary.noDataCount > 0 && (
          <Issue dot="bg-warning" count={summary.noDataCount} label={t("supplierprofitcheck.noData")} />
        )}
        {summary.missingPoCount > 0 && (
          <Issue dot="bg-tone-orange" count={summary.missingPoCount} label={t("supplierprofitcheck.noPoPrice")} />
        )}
        {summary.noGroupPriceCount > 0 && (
          <Issue dot="bg-brand" count={summary.noGroupPriceCount} label={t("supplierprofitcheck.noGroupPrice")} />
        )}
        {summary.losingCount === 0 &&
          summary.noDataCount === 0 &&
          summary.missingPoCount === 0 &&
          summary.noGroupPriceCount === 0 && (
            <div className="flex items-center gap-1.5">
              <CheckCircle className="w-3.5 h-3.5 text-success-soft-foreground" />
              <span className="text-xs text-success-soft-foreground font-medium">
                {t("supplierprofitcheck.allGood")}
              </span>
            </div>
          )}
      </div>
    </div>
  );
}

function Issue({ dot, count, label }: { dot: string; count: number; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={`w-1.5 h-1.5 rounded-full ${dot} shrink-0`} />
      <span className="text-xs">
        <span className="font-bold">{count}</span> <span className="text-muted-foreground">{label}</span>
      </span>
    </div>
  );
}
