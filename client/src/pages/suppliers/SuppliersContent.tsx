// Extracted from ./Suppliers.tsx
import { avatarColor as avatarColorOf, initials as initialsOf } from "@/lib/avatars";
import { ErpRecordAction } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Edit, FileText } from "lucide-react";
import { type SupplierWithStats } from "./supplierDisplay";
import { isZeroBalance } from "./supplierDirectoryRows";
import { useSuppliersState } from "./useSuppliersState";
import { activationProps } from "@/lib/keyboardActivation";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { suppliersCatalog } from "@/i18n/catalog/suppliers";

/** Supplier name with its containers. */
function SupplierNameCell({ supplier }: { supplier: SupplierWithStats }) {
  const { t, tNode } = useModuleTranslation(suppliersCatalog);
  return (
    <div className="flex-1 min-w-0">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="font-semibold text-sm" data-testid={`button-supplier-name-${supplier.id}`}>
          {supplier.legalName}
        </span>
        {!supplier.active && (
          <Badge variant="secondary" className="text-xs">
            {t("suppliers.inactive")}
          </Badge>
        )}
      </div>
      {supplier.containerCount > 0 ? (
        <p className="text-xs text-muted-foreground mt-0.5" data-testid={`text-containers-${supplier.id}`}>
          {tNode("suppliers.containers", {
            count: Number(supplier.containerCount),
            containerCount: supplier.containerCount,
          })}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground mt-0.5">{t("suppliers.noContainers")}</p>
      )}
    </div>
  );
}

export function SuppliersContent({
  formatAmount,
  handleSupplierClick,
  isProperties,
  navigate,
  recordChanges,
  sortedSuppliers,
}: Pick<
  ReturnType<typeof useSuppliersState>,
  "formatAmount" | "handleSupplierClick" | "isProperties" | "navigate" | "recordChanges" | "sortedSuppliers"
>) {
  const { t } = useModuleTranslation(suppliersCatalog);
  return (
    <div className="space-y-2">
      {sortedSuppliers.map((supplier) => (
        <div
          key={supplier.id}
          className="rounded-xl border bg-card p-4 cursor-pointer hover-elevate flex items-center gap-4 group"
          {...activationProps(() => handleSupplierClick(supplier), { role: null })}
          data-testid={`row-supplier-${supplier.id}`}
        >
          {/* Avatar */}
          <div
            className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 text-sm font-bold ${avatarColorOf(supplier.legalName)}`}
          >
            {initialsOf(supplier.legalName)}
          </div>

          {/* Name + meta */}
          <SupplierNameCell supplier={supplier} />

          <SupplierRowBalance supplier={supplier} formatAmount={formatAmount} />

          {/* Actions */}
          <StopRowActivation className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 touch:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate(`${isProperties ? "/properties" : ""}/suppliers/${supplier.id}/proformas`)}
              data-testid={`button-proformas-supplier-${supplier.id}`}
              title={t("suppliers.proformas")}
            >
              <FileText className="h-4 w-4" />
            </Button>
            <ErpRecordAction
              variant="ghost"
              size="icon"
              onClick={() => {
                if (recordChanges.allowed)
                  navigate(`${isProperties ? "/properties" : ""}/suppliers/${supplier.id}/edit`);
              }}
              permitted={recordChanges.allowed}
              deniedReason={recordChanges.reason}
              data-testid={`button-edit-supplier-${supplier.id}`}
              title={recordChanges.reason ?? t("suppliers.edit")}
              aria-label={recordChanges.reason ?? t("suppliers.editSupplier")}
            >
              <Edit className="h-4 w-4" />
            </ErpRecordAction>
          </StopRowActivation>
        </div>
      ))}
    </div>
  );
}

function SupplierRowBalance({
  supplier,
  formatAmount,
}: { supplier: SupplierWithStats } & Pick<ReturnType<typeof useSuppliersState>, "formatAmount">) {
  const { t } = useModuleTranslation(suppliersCatalog);
  return (
    <>
      <div className="shrink-0 text-end hidden sm:block">
        {isZeroBalance(supplier.balance) ? (
          <span className="text-xs text-muted-foreground" data-testid={`text-balance-${supplier.id}`}>
            —
          </span>
        ) : (
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono font-semibold ${
              supplier.balance > 0
                ? "bg-destructive-soft text-destructive-soft-foreground"
                : "bg-success-soft text-success-soft-foreground"
            }`}
            data-testid={`text-balance-${supplier.id}`}
          >
            {formatAmount(Math.abs(supplier.balance))}
            <span className="ms-1 opacity-70 text-[11px]">
              {supplier.balance > 0 ? t("suppliers.cr") : t("suppliers.dr")}
            </span>
          </span>
        )}
      </div>

      {/* Mobile balance */}
      <div className="shrink-0 sm:hidden">
        {!isZeroBalance(supplier.balance) && (
          <span
            className={`text-xs font-mono font-semibold ${
              supplier.balance > 0 ? "text-destructive-soft-foreground" : "text-success-soft-foreground"
            }`}
            data-testid={`text-balance-mobile-${supplier.id}`}
          >
            {formatAmount(Math.abs(supplier.balance))}
          </span>
        )}
      </div>
    </>
  );
}
