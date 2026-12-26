import { ArrowLeft, UserX, UserCheck, Upload, DollarSign, Phone, Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";

import { getAvatarColor, getInitials } from "./utils";
import { ViewUsd } from "@/components/ViewUsd";
import { EndContractDialog } from "../factory-worker-detail/dialogs/EndContractDialog";
import { GenerateMissingAccountingEntryDialog } from "../factory-worker-detail/dialogs/GenerateMissingAccountingEntryDialog";
import { MarkPayrollPaidDialog } from "../factory-worker-detail/dialogs/MarkPayrollPaidDialog";
import { DocumentPreviewDialog } from "../factory-worker-detail/dialogs/DocumentPreviewDialog";
import { PayrollDetailDialog } from "../factory-worker-detail/dialogs/PayrollDetailDialog";
import { PersonStatusBadge } from "../people/PeopleRoster";
import { PersonInfoRow } from "../people/PersonDetailParts";
import { useFactoryWorkerDetailViewTabs } from "./useFactoryWorkerDetailViewTabs";
import { FactoryWorkerDetailTabs } from "./FactoryWorkerDetailTabs";
import {
  FactoryWorkerDeleteDocumentDialog,
  type FactoryWorkerDetailModelProps,
} from "./FactoryWorkerDeleteDocumentDialog";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog } from "@/i18n/catalog/factory-staff";
export type { FactoryWorkerDetailModelProps } from "./FactoryWorkerDeleteDocumentDialog";

export function FactoryWorkerDetailView({ model }: FactoryWorkerDetailModelProps) {
  const { t, tNode } = useModuleTranslation(factoryStaffCatalog);
  const tabs = useFactoryWorkerDetailViewTabs(model);

  if (!model.workerId)
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        {t("factory-staff.invalidWorkerId")}
      </div>
    );

  if (model.workerLoading) {
    return <WorkerDetailSkeleton />;
  }

  if (model.workerError || !model.worker) {
    return (
      <div className="space-y-4">
        <Button
          aria-label={t("factory-staff.back")}
          variant="ghost"
          size="icon"
          onClick={() => model.navigate("/factory/payroll-hub?section=workers")}
          data-testid="button-back-error"
        >
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
        </Button>
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          {t("factory-staff.workerNotFound")}
        </div>
      </div>
    );
  }

  const infoRow = (label: string, value: string | number | null | undefined, testId?: string) => (
    <PersonInfoRow label={label} value={value || "—"} testId={testId} />
  );

  const avatarColor = getAvatarColor(model.worker.fullName);

  const renderDollarSign = (activeModelWorker: NonNullable<FactoryWorkerDetailModelProps["model"]["worker"]>) => (
    <div className="border-t pt-3 space-y-2">
      {activeModelWorker.employeeCode && <CodeSection activeModelWorker={activeModelWorker} />}
      {activeModelWorker.nationality && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground text-xs">{t("factory-staff.nationality")}</span>
          <span className="text-xs ms-auto">{activeModelWorker.nationality}</span>
        </div>
      )}
      {activeModelWorker.phone1 && (
        <div className="flex items-center gap-2 text-sm">
          <Phone className="h-3 w-3 text-muted-foreground shrink-0" />
          <span className="text-xs ms-auto" data-testid="text-worker-phone">
            {activeModelWorker.phone1}
          </span>
        </div>
      )}
      {activeModelWorker.dateJoined && (
        <div className="flex items-center gap-2 text-sm">
          <Calendar className="h-3 w-3 text-muted-foreground shrink-0" />
          <span className="text-xs ms-auto">
            {tNode("factory-staff.joined", { dateJoined: model.formatDate(activeModelWorker.dateJoined) })}
          </span>
        </div>
      )}
      {activeModelWorker.salaryType && (
        <div className="flex items-center gap-2 text-sm">
          <DollarSign className="h-3 w-3 text-muted-foreground shrink-0" />
          <span className="text-xs ms-auto">
            {activeModelWorker.salaryType} — <ViewUsd value={activeModelWorker.baseSalary} />
          </span>
        </div>
      )}
    </div>
  );
  return (
    <div className="space-y-4">
      <Button
        aria-label={t("factory-staff.back")}
        variant="ghost"
        size="icon"
        onClick={() => model.navigate("/factory/payroll-hub?section=workers")}
        data-testid="button-back-workers"
      >
        <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
      </Button>

      <div className="flex flex-col lg:flex-row gap-6 items-stretch lg:items-start">
        <div className="w-full lg:w-72 shrink-0 space-y-4">
          <Card>
            <CardContent className="p-5 space-y-4">
              <div className="flex flex-col items-center text-center gap-3">
                <div className="relative">
                  <Avatar className={`h-20 w-20 text-lg font-bold ${avatarColor}`}>
                    {model.worker.photoUrl ? (
                      <AvatarImage
                        src={model.worker.photoUrl}
                        alt={model.worker.fullName}
                        data-testid="img-worker-photo"
                      />
                    ) : null}
                    <AvatarFallback className={avatarColor} data-testid="text-worker-avatar">
                      {getInitials(model.worker.fullName)}
                    </AvatarFallback>
                  </Avatar>
                </div>
                <WorkerNameSection worker={model.worker} />
                <PersonStatusBadge active={model.worker.active} data-testid="badge-worker-status" />
              </div>
              {renderDollarSign(model.worker)}

              {model.canChangeExistingRecords && (
                <div className="border-t pt-3 space-y-2">
                  <input
                    type="file"
                    accept="image/*"
                    ref={model.fileInputRef}
                    className="hidden"
                    onChange={voidAsync(model.handlePhotoUpload)}
                    aria-label={t("factory-staff.uploadPhoto")}
                    data-testid="input-photo-upload"
                  />
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => model.fileInputRef.current?.click()}
                    data-testid="button-upload-photo"
                  >
                    <Upload className="h-3.5 w-3.5 me-2" />
                    {t("factory-staff.uploadPhoto")}
                  </Button>
                  {model.worker.active ? (
                    <Button
                      variant="destructive"
                      className="w-full"
                      onClick={model.openEndContract}
                      data-testid="button-end-contract"
                    >
                      <UserX className="h-3.5 w-3.5 me-2" />
                      {t("factory-staff.endContract2")}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      className="w-full text-success-soft-foreground border-success"
                      onClick={() =>
                        model.wrapAdminAction(
                          () => model.reactivateMutation.mutate(),
                          t("factory-staff.reactivateWorker")
                        )
                      }
                      disabled={model.reactivateMutation.isPending}
                      data-testid="button-reactivate-worker"
                    >
                      <UserCheck className="h-3.5 w-3.5 me-2" />
                      {model.reactivateMutation.isPending
                        ? t("factory-staff.reactivating")
                        : t("factory-staff.reactivateWorker")}
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {!model.statsLoading && model.stats && (
            <Card>
              <CardHeader className="pb-2 pt-4 px-5">
                <CardTitle className="text-sm text-muted-foreground">{t("factory-staff.productionStats")}</CardTitle>
              </CardHeader>
              <CardContent className="px-5 pb-4 space-y-3">
                <div className="text-center">
                  <p className="text-2xl font-bold" data-testid="text-stat-bales">
                    {model.stats.totalBales}
                  </p>
                  <p className="text-xs text-muted-foreground">{t("factory-staff.totalBales")}</p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div>
                    <p className="font-semibold text-sm" data-testid="text-stat-kg">
                      {parseFloat(model.stats.totalKg).toFixed(1)}
                    </p>
                    <p className="text-xs text-muted-foreground">KG</p>
                  </div>
                  <div>
                    <p className="font-semibold text-sm" data-testid="text-stat-paid">
                      <ViewUsd value={model.stats.totalPaid} />
                    </p>
                    <p className="text-xs text-muted-foreground">{t("factory-staff.paid")}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        <FactoryWorkerDetailTabs model={model} tabs={tabs} infoRow={infoRow} worker={model.worker} />
      </div>

      <EndContractDialog
        cashAccounts={model.cashAccounts}
        endCalculating={model.endCalculating}
        endCashAccountId={model.endCashAccountId}
        endEnd={model.endEnd}
        endOpen={model.endOpen}
        endResult={model.endResult}
        endStart={model.endStart}
        endStep={model.endStep}
        endSubmitting={model.endSubmitting}
        handleCalculate={model.handleCalculate}
        handleEndContract={model.handleEndContract}
        handleSkipAndEnd={model.handleSkipAndEnd}
        payrollBalance={model.payrollBalance}
        setEndCashAccountId={model.setEndCashAccountId}
        setEndEnd={model.setEndEnd}
        setEndOpen={model.setEndOpen}
        setEndResult={model.setEndResult}
        setEndStart={model.setEndStart}
        setEndStep={model.setEndStep}
        worker={model.worker}
      />

      {/* Fix Accounting Dialog */}
      <GenerateMissingAccountingEntryDialog
        cashAccounts={model.cashAccounts}
        fixAcctCashId={model.fixAcctCashId}
        fixAcctMutation={model.fixAcctMutation}
        fixAcctOpen={model.fixAcctOpen}
        fixAcctTargetId={model.fixAcctTargetId}
        setFixAcctCashId={model.setFixAcctCashId}
        setFixAcctOpen={model.setFixAcctOpen}
        setFixAcctTargetId={model.setFixAcctTargetId}
        wrapAdminAction={model.wrapAdminAction}
      />

      <MarkPayrollPaidDialog
        cashAccounts={model.cashAccounts}
        markPaidMutation={model.markPaidMutation}
        payCashAccountId={model.payCashAccountId}
        payOpen={model.payOpen}
        payTargetId={model.payTargetId}
        setPayCashAccountId={model.setPayCashAccountId}
        setPayOpen={model.setPayOpen}
        setPayTargetId={model.setPayTargetId}
        wrapAdminAction={model.wrapAdminAction}
      />

      {/* Image Viewer Dialog */}
      <DocumentPreviewDialog setViewingDoc={model.setViewingDoc} viewingDoc={model.viewingDoc} />

      {/* Delete Document Confirmation */}
      <FactoryWorkerDeleteDocumentDialog model={model} />
      {/* Payroll Detail Dialog */}
      <PayrollDetailDialog
        detailPayrollId={model.detailPayrollId}
        payrollDetail={model.payrollDetail}
        payrollDetailLoading={model.payrollDetailLoading}
        setDetailPayrollId={model.setDetailPayrollId}
      />

      {model.AdminDialog}
    </div>
  );
}

function WorkerDetailSkeleton() {
  return (
    <div className="flex gap-6">
      <Skeleton className="w-72 h-96 shrink-0 rounded-md" />
      <Skeleton className="flex-1 h-96 rounded-md" />
    </div>
  );
}

function WorkerNameSection({ worker }: { worker: NonNullable<FactoryWorkerDetailModelProps["model"]["worker"]> }) {
  return (
    <div>
      <h2 className="font-bold text-lg leading-tight" data-testid="text-worker-name">
        {worker.fullName}
      </h2>
      {worker.position && (
        <p className="text-sm text-muted-foreground mt-0.5" data-testid="text-worker-position">
          {worker.position}
        </p>
      )}
      {worker.department && <p className="text-xs text-muted-foreground">{worker.department}</p>}
    </div>
  );
}

function CodeSection({
  activeModelWorker,
}: {
  activeModelWorker: NonNullable<FactoryWorkerDetailModelProps["model"]["worker"]>;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground text-xs">{t("factory-staff.code")}</span>
      <span className="font-mono text-xs ms-auto" data-testid="text-worker-code">
        {activeModelWorker.employeeCode}
      </span>
    </div>
  );
}
