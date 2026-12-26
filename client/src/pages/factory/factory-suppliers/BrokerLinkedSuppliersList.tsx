// Extracted from ./BrokerOverviewPanel.tsx
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/page-state";
import { Button } from "@/components/ui/button";
import {
  ArrowRightLeft,
  Calendar,
  ChevronRight,
  Clock,
  DollarSign,
  GitBranch,
  Link2,
  Package,
  Plus,
  Users,
} from "lucide-react";
import { CurrencyBalance, SupplierWithBalance } from "./factorySupplierTypes";
import { DirectContainer } from "./AssignContainersDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

export function BrokerLinkedSuppliersList({
  children,
  canAddLinkedSupplier,
  onAddLinkedSupplier,
  openChildStatement,
  formatDate,
  canChangeExistingRecords,
  directContainers,
  onAssignContainersTo,
  onManageSupplierLink,
  canRecordFxTransfer,
  openFxConversionDialog,
  canRecordPayment,
  openPaymentDialog,
}: {
  children: SupplierWithBalance[];
  canAddLinkedSupplier: boolean;
  onAddLinkedSupplier: () => void;
  openChildStatement: (id: number) => void;
  formatDate: (val: string) => string;
  canChangeExistingRecords: boolean;
  directContainers: DirectContainer[];
  onAssignContainersTo: (supplierId: number, supplierName: string) => void;
  onManageSupplierLink: (supplier: SupplierWithBalance) => void;
  canRecordFxTransfer: boolean;
  openFxConversionDialog: (sup: SupplierWithBalance, currencyCode: string, balance: number) => void;
  canRecordPayment: boolean;
  openPaymentDialog: (sup: SupplierWithBalance) => void;
}) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <div className="rounded-xl border overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/20">
        <Link2 className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-semibold">{t("factory-suppliers.linkedSuppliers")}</span>
      </div>
      <div>
        {children.length === 0 ? (
          <EmptyState
            icon={Users}
            title={t("factory-suppliers.noLinkedSuppliersYet")}
            className="rounded-none border-0"
            action={
              canAddLinkedSupplier ? (
                <Button variant="outline" size="sm" onClick={onAddLinkedSupplier}>
                  <Plus className="h-3.5 w-3.5 me-1.5" />
                  {t("factory-suppliers.addLinkedSupplier")}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="divide-y">
            {children.map((child) => (
              <div
                key={child.id}
                className="flex items-center justify-between gap-3 p-4"
                data-testid={`row-child-supplier-${child.id}`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <GitBranch className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <button
                      onClick={() => openChildStatement(child.id)}
                      className="font-semibold hover:underline text-start"
                      data-testid={`link-child-statement-${child.id}`}
                    >
                      {child.name}
                    </button>
                    {!child.isActive && (
                      <Badge variant="secondary" className="text-xs">
                        {t("factory-suppliers.inactive")}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-4 mt-1.5 text-sm text-muted-foreground flex-wrap">
                    <ContainersSection child={child} />
                    {child.pendingContainers > 0 && (
                      <span className="flex items-center gap-1 text-warning-soft-foreground">
                        <Clock className="h-3.5 w-3.5" />
                        {child.pendingContainers} OTW
                      </span>
                    )}
                    {child.lastContainerDate && (
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {tNode("factory-suppliers.last", { lastContainerDate: formatDate(child.lastContainerDate) })}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {canChangeExistingRecords && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onManageSupplierLink(child)}
                      data-testid={`button-manage-supplier-link-${child.id}`}
                      className="text-xs"
                    >
                      <ArrowRightLeft className="h-3.5 w-3.5 me-1" />
                      {t("factory-suppliers.changeBrokerUnlink")}
                    </Button>
                  )}
                  {/* Assign Containers button — only shown when broker has direct containers */}
                  {canChangeExistingRecords && directContainers.length > 0 && child.isActive && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onAssignContainersTo(child.id, child.name)}
                      title={t("factory-suppliers.assignBrokerSDirect")}
                      data-testid={`button-assign-containers-${child.id}`}
                      className="text-xs"
                    >
                      <Package className="h-3.5 w-3.5 me-1" />
                      {t("factory-suppliers.assignContainers3")}
                    </Button>
                  )}
                  {canRecordFxTransfer &&
                    child.isActive &&
                    (() => {
                      const childNonUsd = (child.currencyBalances || []).filter(
                        (c: CurrencyBalance) => c.currencyCode !== "USD" && c.balance > 0.005
                      );
                      return childNonUsd.map((cb: CurrencyBalance) => (
                        <Button
                          key={cb.currencyCode}
                          variant="ghost"
                          size="icon"
                          onClick={() => openFxConversionDialog(child, cb.currencyCode, cb.balance)}
                          title={t("factory-suppliers.fxSettlementSettleUsd", {
                            currencyCode: String(cb.currencyCode),
                          })}
                          data-testid={`button-fx-child-${child.id}-${cb.currencyCode}`}
                        >
                          <ArrowRightLeft className="h-4 w-4 text-blue-500 dark:text-blue-400" />
                        </Button>
                      ));
                    })()}
                  {canRecordPayment && child.isActive && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openPaymentDialog(child)}
                      title={t("factory-suppliers.recordPayment")}
                      data-testid={`button-pay-child-${child.id}`}
                    >
                      <DollarSign className="h-4 w-4 text-success-soft-foreground" />
                    </Button>
                  )}
                  <Button
                    aria-label={t("factory-suppliers.statement")}
                    variant="ghost"
                    size="icon"
                    onClick={() => openChildStatement(child.id)}
                    data-testid={`button-view-child-statement-${child.id}`}
                  >
                    <ChevronRight className="h-5 w-5 rtl:-scale-x-100" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ContainersSection({ child }: { child: SupplierWithBalance }) {
  const { tNode } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <span className="flex items-center gap-1">
      <Package className="h-3.5 w-3.5" />
      {tNode("factory-suppliers.containers", {
        count: Number(child.totalContainers),
        totalContainers: child.totalContainers,
      })}
    </span>
  );
}
