import { useState, type Dispatch, type SetStateAction } from "react";
import { useToast } from "@/hooks/use-toast";
import type { SupplierWithBalance } from "./factorySupplierTypes";
import { SupplierBrokerLinkDialog } from "./SupplierBrokerLinkDialog";
import { AssignContainersDialog } from "./AssignContainersDialog";
import { BrokerOverviewPanel } from "./BrokerOverviewPanel";
import { FactorySuppliersDialogBundle } from "./FactorySuppliersDialogBundle";
import { blankPaymentForm } from "./useFactorySuppliersModelTypes";
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog, factorySuppliersText } from "@/i18n/catalog/factory-suppliers";

type SuppliersModel = ReturnType<typeof useFactorySuppliersModel>;

export function FactorySuppliersBrokerBranch({ model }: { model: SuppliersModel }) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  const [linkSupplier, setLinkSupplier] = useState<SupplierWithBalance | null>(null);
  const { toast } = useToast();
  if (!model.parentViewSupplierId) return null;
  return (
    <>
      <BrokerOverviewPanel
        parentViewSupplierId={model.parentViewSupplierId}
        allSuppliers={model.allSuppliers}
        subAccountsByParent={model.subAccountsByParent}
        brokerOverviewStatement={model.brokerOverviewStatement}
        brokerOverviewLoading={model.brokerOverviewLoading}
        brokerIncludeOtw={model.brokerIncludeOtw}
        setBrokerIncludeOtw={model.setBrokerIncludeOtw}
        setParentViewSupplierId={model.setParentViewSupplierId}
        openChildStatement={(id) => {
          model.setStatementSupplierId(id);
          model.setStatementReturnToParent(true);
        }}
        openPaymentDialog={(supplier) => {
          model.setPaymentDialogSupplier(supplier);
          model.setPaymentForm(blankPaymentForm(model.today, supplier.id));
        }}
        openFxConversionDialog={(supplier, currencyCode, balance) => {
          const toId = supplier.parentId || supplier.id;
          const balanceString = balance.toFixed(2);
          model.setFxConversionForm({
            fromSupplierId: supplier.id,
            toSupplierId: toId,
            selectedCurrency: currencyCode,
            amount: balanceString,
            availableBalance: balanceString,
            supplierBalance: balanceString,
            commissionBalance: "0",
            fxRateToUsd: "",
            date: model.today,
            notes: "",
            effectiveDate: "",
          });
          model.setFxSourceType("supplier");
          model.setFxConversionOpen(true);
        }}
        formatNum={model.formatNum}
        formatDate={model.formatDate}
        directContainers={model.directContainers}
        directContainersLoading={model.directContainersLoading}
        onAddLinkedSupplier={() => {
          model.setCreateSubAccountParentId(model.parentViewSupplierId);
          model.resetForm(model.parentViewSupplierId);
          model.setCreateOpen(true);
        }}
        onAssignContainersTo={(supplierId, supplierName) =>
          model.setAssignTarget({ id: supplierId, name: supplierName })
        }
        onManageSupplierLink={setLinkSupplier}
        canAddLinkedSupplier={model.canCreateSupplier}
        canChangeExistingRecords={model.canChangeExistingRecords}
        canRecordFxTransfer={model.canRecordFxTransfer}
        canRecordPayment={model.canRecordSupplierPayment}
      />
      {linkSupplier && model.canChangeExistingRecords && (
        <SupplierBrokerLinkDialog
          key={linkSupplier.id}
          supplier={linkSupplier}
          allSuppliers={model.allSuppliers}
          onClose={() => setLinkSupplier(null)}
          isPending={model.updateMutation.isPending}
          onConfirm={(parentId) =>
            model.wrapAdminAction(() => {
              model.updateMutation.mutate(
                { id: linkSupplier.id, parentId, isBroker: false },
                {
                  onSuccess: createOnSuccess({ setLinkSupplier, toast, parentId, t }),
                }
              );
            }, t("factory-suppliers.changeSupplierBroker"))
          }
        />
      )}
      <BrokerAssignContainers key={model.assignTarget?.id ?? "closed"} model={model} />
      <FactorySuppliersDialogBundle model={model} />
    </>
  );
}

function BrokerAssignContainers({ model }: { model: SuppliersModel }) {
  return (
    <AssignContainersDialog
      open={!!model.assignTarget}
      onClose={() => model.setAssignTarget(null)}
      linkedSupplier={model.assignTarget}
      containers={model.directContainers}
      onAssign={(containerIds) => {
        if (model.assignTarget)
          model.assignContainersMutation.mutate({ containerIds, targetSupplierId: model.assignTarget.id });
      }}
      isPending={model.assignContainersMutation.isPending}
    />
  );
}

function createOnSuccess({
  setLinkSupplier,
  toast,
  parentId,
  t,
}: {
  setLinkSupplier: Dispatch<SetStateAction<SupplierWithBalance | null>>;
  toast: ReturnType<typeof useToast>["toast"];
  parentId: number | null;
  t: typeof factorySuppliersText;
}) {
  return () => {
    setLinkSupplier(null);
    toast({
      title:
        parentId === null ? t("factory-suppliers.supplierUnlinked") : t("factory-suppliers.supplierMovedToAnother"),
    });
  };
}
