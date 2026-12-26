import { useState, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Package } from "lucide-react";
import { StatementResponse, SupplierWithBalance, type StatementDisplayRow } from "./factorySupplierTypes";
import { LinkedSupplierExposure } from "./LinkedSupplierExposure";
import type { useFactorySuppliersModel } from "./useFactorySuppliersModel";

type SuppliersModel = ReturnType<typeof useFactorySuppliersModel>;

import { CurrencyPools } from "./CurrencyPools";
import { deriveSupplierStatementView } from "./supplierStatementView";
import { SupplierStatementTransfers } from "./SupplierStatementTransfers";
import { SupplierStatementHeader } from "./SupplierStatementHeader";
import { SupplierStatementActiveTotals } from "./SupplierStatementActiveTotals";
import { SupplierStatementDetailsCard } from "./SupplierStatementDetailsCard";
import { SupplierStatementRenameDialog } from "./SupplierStatementRenameDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySuppliersCatalog } from "@/i18n/catalog/factory-suppliers";

export interface SupplierStatementProps {
  statementSupplierId: number;
  statementData: StatementResponse | undefined;
  statementLoading: boolean;
  statementError: boolean;
  supplierIncludeOtw: boolean;
  setSupplierIncludeOtw: (val: boolean) => void;
  collapsedStmtSections: Set<string>;
  toggleStmtSection: (key: string) => void;
  isBrokerStatement: boolean;
  statementReturnToParent: boolean;
  setStatementSupplierId: (id: number | null) => void;
  setStatementReturnToParent: (val: boolean) => void;
  openFxConversionDialog: (
    fromSupplierId: number,
    toSupplierId: number,
    currencyCode: string,
    netPayable: string,
    totalCommission?: string
  ) => void;
  formatNum: (val: string) => string;
  formatDate: (val: string) => string;
  today: string;
  fxConversionOpen: boolean;
  setFxConversionOpen: (val: boolean) => void;
  fxConversionForm: SuppliersModel["fxConversionForm"];
  setFxConversionForm: SuppliersModel["setFxConversionForm"];
  fxSourceType: "supplier" | "commission" | "both";
  setFxSourceType: (val: "supplier" | "commission" | "both") => void;
  allSuppliers: SupplierWithBalance[];
  subAccountsByParent: Record<number, SupplierWithBalance[]>;
  wrapAdminAction: (fn: () => void, title: string) => void;
  deleteFxTransferMutation: SuppliersModel["deleteFxTransferMutation"];
  statDateFilter: "all" | "today" | "yesterday" | "this_month" | "this_year";
  setStatDateFilter: (val: "all" | "today" | "yesterday" | "this_month" | "this_year") => void;
  onEditPayment: (payment: Record<string, unknown>) => void;
  onDeletePayment: (id: number) => void;
  setEditObComm: SuppliersModel["setEditObComm"];
  statusDisplayLabel: (status: string) => string;
  typeBadge: (type: string) => React.ReactNode;
  displayedRows: StatementDisplayRow[];
  balanceByKey: Record<string, { bal: number; cc: string }>;
  sfTotalPurchases: number;
  sfTotalPayments: number;
  sfPurchasesQty: number;
  sfTxCount: number;
  currencyTotals: Record<string, number>;
  primaryCc: string;
  onRenameSupplier?: (id: number, newName: string) => void;
  onDeleteSupplier?: (id: number) => void;
  /** False for read-only company roles: no FX settle, FX delete or other edits. */
  canRecordFxTransfer?: boolean;
  canChangeExistingRecords?: boolean;
}

export function SupplierStatement({
  statementSupplierId,
  statementData,
  statementLoading,
  statementError,
  supplierIncludeOtw,
  setSupplierIncludeOtw,
  collapsedStmtSections,
  toggleStmtSection,
  isBrokerStatement,
  statementReturnToParent,
  setStatementSupplierId,
  setStatementReturnToParent,
  openFxConversionDialog,
  formatNum,
  formatDate,
  today,
  setFxConversionOpen,
  setFxConversionForm,
  setFxSourceType,
  subAccountsByParent,
  wrapAdminAction,
  deleteFxTransferMutation,
  statDateFilter,
  setStatDateFilter,
  onEditPayment,
  onDeletePayment,
  statusDisplayLabel,
  typeBadge,
  displayedRows,
  balanceByKey,
  sfTotalPurchases,
  sfTotalPayments,
  sfPurchasesQty,
  sfTxCount,
  currencyTotals,
  primaryCc,
  onRenameSupplier,
  onDeleteSupplier,
  canRecordFxTransfer = true,
  canChangeExistingRecords = true,
}: SupplierStatementProps) {
  const { t, tNode } = useModuleTranslation(factorySuppliersCatalog);
  const [showRename, setShowRename] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  if (statementLoading) {
    return (
      <div className="space-y-4">
        <div className="text-center py-8 text-muted-foreground">
          <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm">{t("factory-suppliers.loadingStatement")}</p>
        </div>
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (statementError) {
    return (
      <div className="rounded-xl border p-8 text-center text-muted-foreground">
        <Package className="h-12 w-12 mx-auto mb-3 opacity-50" />
        <p className="text-lg font-medium">{t("factory-suppliers.couldNotLoadStatement")}</p>
        <p className="text-sm mt-1">{t("factory-suppliers.pleaseGoBackAnd")}</p>
      </div>
    );
  }

  if (!statementData) return null;
  const sv = deriveSupplierStatementView({ statementData, formatNum });
  const { activeContainerCount } = sv;

  return (
    <div className="space-y-6">
      <SupplierStatementHeader
        statementData={statementData}
        setStatementSupplierId={setStatementSupplierId}
        statementReturnToParent={statementReturnToParent}
        setStatementReturnToParent={setStatementReturnToParent}
        subAccountsByParent={subAccountsByParent}
        onRenameSupplier={onRenameSupplier}
        setRenameDraft={setRenameDraft}
        setShowRename={setShowRename}
        onDeleteSupplier={onDeleteSupplier}
        setShowDeleteConfirm={setShowDeleteConfirm}
        isBrokerStatement={isBrokerStatement}
        supplierIncludeOtw={supplierIncludeOtw}
        setSupplierIncludeOtw={setSupplierIncludeOtw}
      />

      <SupplierStatementActiveTotals
        isBrokerStatement={isBrokerStatement}
        activeContainerCount={activeContainerCount}
        statementData={statementData}
        sv={sv}
      />

      {statementData.supplier && !isBrokerStatement && (
        <SupplierStatementDetailsCard
          toggleStmtSection={toggleStmtSection}
          collapsedStmtSections={collapsedStmtSections}
          statementData={statementData}
        />
      )}

      {statementData.currencyGroups &&
        (statementData.currencyGroups.length > 1 ||
          (statementData.currencyGroups.length === 1 && statementData.currencyGroups[0].currencyCode !== "USD")) && (
          <CurrencyPools
            statementData={statementData}
            statementSupplierId={statementSupplierId}
            collapsedStmtSections={collapsedStmtSections}
            toggleStmtSection={toggleStmtSection}
            today={today}
            formatNum={formatNum}
            setFxSourceType={setFxSourceType}
            setFxConversionForm={setFxConversionForm}
            setFxConversionOpen={setFxConversionOpen}
            openFxConversionDialog={openFxConversionDialog}
            canRecordFxTransfer={canRecordFxTransfer}
          />
        )}

      {isBrokerStatement && (
        <LinkedSupplierExposure
          statementData={statementData}
          statementSupplierId={statementSupplierId}
          supplierIncludeOtw={supplierIncludeOtw}
          collapsedStmtSections={collapsedStmtSections}
          toggleStmtSection={toggleStmtSection}
          setStatementReturnToParent={setStatementReturnToParent}
          setStatementSupplierId={setStatementSupplierId}
          formatDate={formatDate}
          formatNum={formatNum}
          openFxConversionDialog={openFxConversionDialog}
          canRecordFxTransfer={canRecordFxTransfer}
        />
      )}

      <SupplierStatementTransfers
        statementData={statementData}
        toggleStmtSection={toggleStmtSection}
        collapsedStmtSections={collapsedStmtSections}
        statementSupplierId={statementSupplierId}
        formatDate={formatDate}
        formatNum={formatNum}
        canChangeExistingRecords={canChangeExistingRecords}
        wrapAdminAction={wrapAdminAction}
        deleteFxTransferMutation={deleteFxTransferMutation}
        primaryCc={primaryCc}
        sfTotalPurchases={sfTotalPurchases}
        sfTotalPayments={sfTotalPayments}
        sfPurchasesQty={sfPurchasesQty}
        sfTxCount={sfTxCount}
        currencyTotals={currencyTotals}
        statDateFilter={statDateFilter}
        setStatDateFilter={setStatDateFilter}
        displayedRows={displayedRows}
        balanceByKey={balanceByKey}
        typeBadge={typeBadge}
        statusDisplayLabel={statusDisplayLabel}
        onEditPayment={onEditPayment}
        onDeletePayment={onDeletePayment}
      />

      {/* Rename dialog */}
      <SupplierStatementRenameDialog
        showRename={showRename}
        setShowRename={setShowRename}
        renameDraft={renameDraft}
        onRenameSupplier={onRenameSupplier}
        statementSupplierId={statementSupplierId}
      />

      {/* Delete confirm dialog */}
      <Dialog open={showDeleteConfirm} onOpenChange={(v) => !v && setShowDeleteConfirm(false)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("factory-suppliers.deleteSupplier")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {tNode("factory-suppliers.permanentlyDeleteThisCannot", {
              name: <span className="font-semibold text-foreground">{statementData.supplier.name}</span>,
            })}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeleteConfirm(false)}>
              {t("factory-suppliers.cancel")}
            </Button>
            <DeleteButton
              onDeleteSupplier={onDeleteSupplier}
              statementSupplierId={statementSupplierId}
              setShowDeleteConfirm={setShowDeleteConfirm}
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeleteButton({
  onDeleteSupplier,
  statementSupplierId,
  setShowDeleteConfirm,
}: {
  onDeleteSupplier: SupplierStatementProps["onDeleteSupplier"];
  statementSupplierId: SupplierStatementProps["statementSupplierId"];
  setShowDeleteConfirm: Dispatch<SetStateAction<boolean>>;
}) {
  const { t } = useModuleTranslation(factorySuppliersCatalog);
  return (
    <Button
      variant="destructive"
      onClick={() => {
        onDeleteSupplier?.(statementSupplierId);
        setShowDeleteConfirm(false);
      }}
      data-testid="button-confirm-delete-supplier"
    >
      {t("factory-suppliers.delete")}
    </Button>
  );
}
