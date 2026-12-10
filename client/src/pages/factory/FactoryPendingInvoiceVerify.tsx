import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { Button } from "@/components/ui/button";
import { FACTORY_MOBILE_ACTION_BAR_CLEARANCE } from "@/components/ui/factory-mobile";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { FactoryPendingInvoiceVerifyDialog1 } from "./factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDialog1";
import { FactoryPendingInvoiceVerifyDialog2 } from "./factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDialog2";
import { FactoryPendingInvoiceVerifyDialog3 } from "./factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDialog3";
import { FactoryPendingInvoiceVerifyDialog4 } from "./factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDialog4";
import { FactoryPendingInvoiceVerifyDialog5 } from "./factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDialog5";
import { FactoryPendingInvoiceVerifyDialog6 } from "./factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDialog6";
import { FactoryPendingInvoiceVerifyDialog7 } from "./factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDialog7";
import { FactoryPendingInvoiceVerifyDetailCard } from "./factorypendinginvoiceverify/components/FactoryPendingInvoiceVerifyDetailCard";
import {
  FactoryPendingInvoiceVerifyPageHeaderSection,
  useFactoryPendingInvoiceVerifyState,
} from "./FactoryPendingInvoiceVerifyPageHeaderSection";
import {
  FactoryPendingInvoiceVerifyCardSection,
  FactoryPendingInvoiceContainerForm,
  FactoryPendingInvoiceVerifySection,
} from "./FactoryPendingInvoiceVerifyCardSection";
import { FactoryPendingInvoiceOrderLinesFallback } from "./FactoryPendingInvoiceOrderLinesFallback";
import { FactoryPendingInvoiceVerifyActions } from "./FactoryPendingInvoiceVerifyActions";
import { FactoryPendingInvoiceProformaDialog } from "./FactoryPendingInvoiceProformaDialog";

export default function FactoryPendingInvoiceVerify() {
  const {
    addChargeMutation,
    applyProductionPricesMutation,
    applyProformaMutation,
    applySellingPricesMutation,
    assignContainerMutation,
    bookingInfo,
    canChange,
    chargeAccountOpen,
    chargeAmount,
    chargeLedgerAccountId,
    chargeName,
    chargeType,
    charges,
    containerNotes,
    containerNumber,
    currentUser,
    destination,
    fetchFinalizePreview,
    finalizeMutation,
    forceSyncMutation,
    handleAddCharge,
    handleExportExcel,
    handleExportExcelNoCharges,
    handleExportLoadingStatus,
    handleExportPdf,
    handleExportPdfNoCharges,
    isAdminOrOwner,
    isDeveloper,
    isLoading,
    isLoadingStatus,
    isPending,
    isVerified,
    ledgerAccounts,
    model,
    navigate,
    orderDetail,
    orderId,
    previewLoading,
    proformas,
    recordChanges,
    removeChargeMutation,
    returnToLoadingMutation,
    setBookingInfo,
    setChargeAccountOpen,
    setChargeAmount,
    setChargeLedgerAccountId,
    setChargeName,
    setChargeType,
    setContainerNotes,
    setContainerNumber,
    setDestination,
    setSelectedProformaId,
    setShippingCompany,
    setShowApproveDialog,
    setShowFixBalesDialog,
    setShowProformaDialog,
    setShowRecoverDialog,
    setShowReturnDialog,
    setShowViewProformaDialog,
    shippingCompany,
    showViewProformaDialog,
    totalNotLoadedBales,
    totalNotLoadedWeight,
    verification,
    verificationLoading,
    verifyMutation,
    viewedMasterProforma,
  } = useFactoryPendingInvoiceVerifyState();

  if (isLoading) {
    return (
      <div className="flex flex-col h-full p-6">
        <Skeleton className="h-10 w-64 mb-4" />
        <div className="grid grid-cols-2 gap-4 mb-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div
      className={`flex h-full flex-col overflow-y-auto sm:p-4 lg:p-6 ${isPending || isVerified ? `${FACTORY_MOBILE_ACTION_BAR_CLEARANCE} sm:pb-4 lg:pb-6` : ""}`}
    >
      <FactoryPendingInvoiceVerifyPageHeaderSection
        applyProductionPricesMutation={applyProductionPricesMutation}
        applyProformaMutation={applyProformaMutation}
        applySellingPricesMutation={applySellingPricesMutation}
        canChange={canChange}
        handleExportExcel={handleExportExcel}
        handleExportExcelNoCharges={handleExportExcelNoCharges}
        handleExportLoadingStatus={handleExportLoadingStatus}
        handleExportPdf={handleExportPdf}
        handleExportPdfNoCharges={handleExportPdfNoCharges}
        isAdminOrOwner={isAdminOrOwner}
        isLoadingStatus={isLoadingStatus}
        isVerified={isVerified}
        navigate={navigate}
        orderId={orderId}
        returnToLoadingMutation={returnToLoadingMutation}
        setSelectedProformaId={setSelectedProformaId}
        setShowProformaDialog={setShowProformaDialog}
        setShowReturnDialog={setShowReturnDialog}
        setShowViewProformaDialog={setShowViewProformaDialog}
      />

      {/* Fallback notice — shown only to Developer role when bale records are missing but order lines cover the data */}
      {!verificationLoading &&
        verification?.dataSource === "order_lines" &&
        hasRolePermission(currentUser?.role, "system.developer") && (
          <FactoryPendingInvoiceOrderLinesFallback
            isAdminOrOwner={isAdminOrOwner}
            canChange={canChange}
            setShowRecoverDialog={setShowRecoverDialog}
          />
        )}

      {/* Recovery banner — shown when the order has 0 linked bales, no fallback, and the user is admin */}
      {!verificationLoading &&
        (verification?.totalLoadedBales ?? 0) === 0 &&
        // An empty, active continuation is normal — it has not scanned yet.
        // Recovery is relevant only after the loading was submitted.
        !["LOADING", "DRAFT"].includes(verification?.order?.status || "") &&
        verification?.dataSource !== "order_lines" &&
        isAdminOrOwner &&
        canChange && (
          <div
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950 p-4"
            data-testid="panel-zero-bales-warning"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                  No bale records found for this order
                </p>
                <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">
                  Bale scans may have failed while the database columns were missing. If you have the bale reference
                  numbers, use <strong>Recover Bales</strong> to re-link them. Otherwise use{" "}
                  <strong>Return to Loading</strong> to re-scan.
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              onClick={() => setShowRecoverDialog(true)}
              className="border-amber-400 dark:border-amber-600 text-amber-800 dark:text-amber-200"
              data-testid="button-recover-bales"
            >
              <RefreshCw className="mr-2 h-4 w-4" />
              Recover Bales
            </Button>
          </div>
        )}

      <FactoryPendingInvoiceVerifySection
        totalNotLoadedBales={totalNotLoadedBales}
        totalNotLoadedWeight={totalNotLoadedWeight}
        verification={verification}
      />

      <FactoryPendingInvoiceVerifyDetailCard model={model} />

      <FactoryPendingInvoiceContainerForm
        assignContainerMutation={assignContainerMutation}
        bookingInfo={bookingInfo}
        canChange={canChange}
        containerNotes={containerNotes}
        containerNumber={containerNumber}
        destination={destination}
        recordChanges={recordChanges}
        setBookingInfo={setBookingInfo}
        setContainerNotes={setContainerNotes}
        setContainerNumber={setContainerNumber}
        setDestination={setDestination}
        setShippingCompany={setShippingCompany}
        shippingCompany={shippingCompany}
      />

      {(isPending || isVerified || isLoadingStatus) && (
        <FactoryPendingInvoiceVerifyCardSection
          addChargeMutation={addChargeMutation}
          canChange={canChange}
          chargeAccountOpen={chargeAccountOpen}
          chargeAmount={chargeAmount}
          chargeLedgerAccountId={chargeLedgerAccountId}
          chargeName={chargeName}
          chargeType={chargeType}
          charges={charges}
          handleAddCharge={handleAddCharge}
          ledgerAccounts={ledgerAccounts}
          recordChanges={recordChanges}
          removeChargeMutation={removeChargeMutation}
          setChargeAccountOpen={setChargeAccountOpen}
          setChargeAmount={setChargeAmount}
          setChargeLedgerAccountId={setChargeLedgerAccountId}
          setChargeName={setChargeName}
          setChargeType={setChargeType}
        />
      )}

      <FactoryPendingInvoiceVerifyActions
        isPending={isPending}
        isVerified={isVerified}
        canChange={canChange}
        setShowApproveDialog={setShowApproveDialog}
        verifyMutation={verifyMutation}
        isDeveloper={isDeveloper}
        orderDetail={orderDetail}
        setShowFixBalesDialog={setShowFixBalesDialog}
        forceSyncMutation={forceSyncMutation}
        fetchFinalizePreview={fetchFinalizePreview}
        finalizeMutation={finalizeMutation}
        previewLoading={previewLoading}
      />

      <FactoryPendingInvoiceVerifyDialog1 model={model} />

      <FactoryPendingInvoiceVerifyDialog2 model={model} />

      {/* ── Price warning dialog ─────────────────────────────────────────── */}
      <FactoryPendingInvoiceVerifyDialog3 model={model} />

      <FactoryPendingInvoiceVerifyDialog4 model={model} />

      <FactoryPendingInvoiceVerifyDialog5 model={model} />

      {/* View Proforma dialog */}
      {(() => {
        const activeProformaId = verification?.order?.proformaIdUsed ?? null;
        const activeProformaName =
          viewedMasterProforma?.name ??
          proformas.find((p) => p.id === activeProformaId)?.name ??
          (activeProformaId ? `Proforma #${activeProformaId}` : null);
        const proformaLines = viewedMasterProforma?.lines ?? [];
        return (
          <FactoryPendingInvoiceProformaDialog
            showViewProformaDialog={showViewProformaDialog}
            setShowViewProformaDialog={setShowViewProformaDialog}
            activeProformaName={activeProformaName}
            activeProformaId={activeProformaId}
            viewedMasterProforma={viewedMasterProforma}
            proformaLines={proformaLines}
          />
        );
      })()}

      <FactoryPendingInvoiceVerifyDialog6 model={model} />

      <FactoryPendingInvoiceVerifyDialog7 model={model} />
    </div>
  );
}
