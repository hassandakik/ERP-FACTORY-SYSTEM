// Extracted from ./FactoryPendingInvoiceVerifyDetailCard.tsx
import { statusPillClass } from "@/lib/statusColors";
import { CardHeader, CardTitle } from "@/components/ui/card";
import { ContainerExtraItemsDialog } from "../../container-extra-items-dialog/ContainerExtraItemsDialog";
import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";
import type { VerificationSummary } from "@/pages/factory/factorypendinginvoiceverify/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog } from "@/i18n/catalog/factory-sales";

export type Model = ReturnType<typeof useFactoryPendingInvoiceVerifyModel>;

export function FactoryPendingInvoiceVerifyComparisonSection({
  model,
  verification,
  statusFilter,
  setStatusFilter,
}: {
  model: { model: Model }["model"];
  verification: VerificationSummary | undefined;
  statusFilter: Set<string>;
  setStatusFilter: Dispatch<SetStateAction<Set<string>>>;
}) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  return (
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle className="text-lg">{t("factory-sales.proformaVsLoaded")}</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          {model.orderDetail?.proformaIdUsed || verification?.order?.proformaIdUsed ? (
            <ContainerExtraItemsDialog
              orderId={model.orderId}
              customerId={model.orderDetail?.customerId ?? verification?.order?.customerId}
              status={verification?.order?.status || model.orderDetail?.status}
            />
          ) : null}
          <span className="text-xs text-muted-foreground">{t("factory-sales.filter")}</span>
          {(["OVER_LOADED", "UNDER_LOADED", "MISSING_FROM_LOADED", "LOADED_NOT_IN_PROFORMA"] as const).map((s) => {
            const labels: Record<string, string> = {
              OVER_LOADED: t("factory-sales.overloaded"),
              UNDER_LOADED: t("factory-sales.underLoaded"),
              MISSING_FROM_LOADED: t("factory-sales.missing"),
              LOADED_NOT_IN_PROFORMA: t("factory-sales.notRequested"),
            };
            const colors: Record<string, string> = {
              OVER_LOADED: statusPillClass("success"),
              UNDER_LOADED: statusPillClass("warning"),
              MISSING_FROM_LOADED: statusPillClass("danger"),
              LOADED_NOT_IN_PROFORMA: statusPillClass("warning"),
            };
            const activeColors: Record<string, string> = {
              OVER_LOADED: "bg-success-strong text-white border-success",
              UNDER_LOADED: "bg-warning-strong text-white border-warning",
              MISSING_FROM_LOADED: "bg-destructive text-white border-destructive",
              LOADED_NOT_IN_PROFORMA: "bg-tone-orange text-ink border-tone-orange",
            };
            const active = statusFilter.has(s);
            return (
              <button
                key={s}
                onClick={() => {
                  setStatusFilter((prev) => {
                    const next = new Set(prev);
                    if (next.has(s)) next.delete(s);
                    else next.add(s);
                    return next;
                  });
                }}
                className={`text-xs px-2 py-1 rounded-md border font-medium transition-colors ${active ? activeColors[s] : colors[s]}`}
                data-testid={`filter-status-${s.toLowerCase()}`}
              >
                {labels[s]}
              </button>
            );
          })}
          {statusFilter.size > 0 && (
            <button
              onClick={() => setStatusFilter(new Set())}
              className="text-xs px-2 py-1 rounded-md border border-border text-muted-foreground"
              data-testid="filter-clear"
            >
              {t("factory-sales.clear")}
            </button>
          )}
        </div>
      </div>
    </CardHeader>
  );
}
