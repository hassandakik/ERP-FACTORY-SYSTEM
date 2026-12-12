// Extracted from ./FactoryPendingInvoiceVerifyDetailCard.tsx
import { CardHeader, CardTitle } from "@/components/ui/card";
import { ContainerExtraItemsDialog } from "../../container-extra-items-dialog/ContainerExtraItemsDialog";
import type { useFactoryPendingInvoiceVerifyModel } from "../useFactoryPendingInvoiceVerifyModel";
import type { VerificationSummary } from "@/pages/factory/factorypendinginvoiceverify/types";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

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
  return (
    <CardHeader>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle className="text-lg">Proforma vs Loaded</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          {model.orderDetail?.proformaIdUsed || verification?.order?.proformaIdUsed ? (
            <ContainerExtraItemsDialog
              orderId={model.orderId}
              customerId={model.orderDetail?.customerId ?? verification?.order?.customerId}
              status={verification?.order?.status || model.orderDetail?.status}
            />
          ) : null}
          <span className="text-xs text-muted-foreground">Filter:</span>
          {(["OVER_LOADED", "UNDER_LOADED", "MISSING_FROM_LOADED", "LOADED_NOT_IN_PROFORMA"] as const).map((s) => {
            const labels: Record<string, string> = {
              OVER_LOADED: "Overloaded",
              UNDER_LOADED: "Under-loaded",
              MISSING_FROM_LOADED: "Missing",
              LOADED_NOT_IN_PROFORMA: "Not Requested",
            };
            const colors: Record<string, string> = {
              OVER_LOADED:
                "bg-success-soft text-success-soft-foreground border-success-soft-border",
              UNDER_LOADED:
                "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
              MISSING_FROM_LOADED:
                "bg-destructive-soft text-destructive-soft-foreground border-destructive-soft-border",
              LOADED_NOT_IN_PROFORMA:
                "bg-warning-soft text-warning-soft-foreground border-warning-soft-border",
            };
            const activeColors: Record<string, string> = {
              OVER_LOADED: "bg-green-600 text-white border-success",
              UNDER_LOADED: "bg-yellow-500 text-white border-warning",
              MISSING_FROM_LOADED: "bg-destructive text-white border-destructive",
              LOADED_NOT_IN_PROFORMA: "bg-orange-500 text-white border-warning",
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
              Clear
            </button>
          )}
        </div>
      </div>
    </CardHeader>
  );
}
