// Extracted from ./FactoryWorkerDetailView.tsx
import { CreditCard, Building, Phone } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { FactoryWorkerAdvancesPanel } from "./FactoryWorkerAdvancesPanel";
import { FactoryWorkerDocumentsBalesPanel } from "./FactoryWorkerDocumentsBalesPanel";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { PersonAttendancePanel } from "../people/PersonAttendancePanel";
import { PersonInfoCard } from "../people/PersonDetailParts";
import { type WorkerDetailTab } from "./useFactoryWorkerDetailViewTabs";
import type { useFactoryWorkerDetailViewTabs } from "./useFactoryWorkerDetailViewTabs";
import type { FactoryWorkerDetailModelProps } from "./FactoryWorkerDetailView";
import { FactoryWorkerPayrollHistoryTab } from "./FactoryWorkerPayrollHistoryTab";
import { FactoryWorkerAdvancesHistoryTab } from "./FactoryWorkerAdvancesHistoryTab";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStaffCatalog, factoryStaffText } from "@/i18n/catalog/factory-staff";

export function FactoryWorkerDetailTabs({
  model,
  tabs,
  infoRow,
  worker,
}: {
  model: FactoryWorkerDetailModelProps["model"];
  tabs: ReturnType<typeof useFactoryWorkerDetailViewTabs>;
  infoRow: (label: string, value: string | number | null | undefined, testId?: string) => React.ReactNode;
  worker: NonNullable<FactoryWorkerDetailModelProps["model"]["worker"]>;
}) {
  const { t } = useModuleTranslation(factoryStaffCatalog);
  const fmt = useDisplayUsdFormatter();
  const renderTabsTrigger = createRenderTabsTrigger({ t, model });
  return (
    <div className="flex-1 min-w-0">
      {tabs.activeDetailTab ? (
        <Tabs
          value={tabs.activeDetailTab}
          onValueChange={(value) => tabs.setRequestedDetailTab(value as WorkerDetailTab)}
        >
          {renderTabsTrigger()}
          {model.showProfile && (
            <TabsContent value="profile" className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <PersonInfoCard title={t("factory-staff.personal")}>
                  {infoRow(t("factory-staff.fullName2"), worker.fullName, "text-detail-fullname")}
                  {infoRow(t("factory-staff.fatherName"), worker.fatherName, "text-detail-father")}
                  {infoRow(t("factory-staff.motherName"), worker.motherName, "text-detail-mother")}
                  {infoRow(t("factory-staff.nationalId"), worker.nationalId, "text-detail-nationalid")}
                  {infoRow(t("factory-staff.passport"), worker.passportNumber, "text-detail-passport")}
                  {infoRow(t("factory-staff.dateOfBirth"), model.formatDate(worker.dateOfBirth), "text-detail-dob")}
                  {infoRow(t("factory-staff.gender"), worker.gender, "text-detail-gender")}
                  {infoRow(t("factory-staff.nationality"), worker.nationality, "text-detail-nationality")}
                  {infoRow(t("factory-staff.maritalStatus"), worker.maritalStatus, "text-detail-marital")}
                  {infoRow(t("factory-staff.children"), worker.numberOfChildren ?? "—", "text-detail-children")}
                </PersonInfoCard>

                <PersonInfoCard title={t("factory-staff.contact")} icon={Phone}>
                  {infoRow(t("factory-staff.phone1"), worker.phone1, "text-detail-phone1")}
                  {infoRow(t("factory-staff.phone2"), worker.phone2, "text-detail-phone2")}
                  {infoRow(t("factory-staff.emergencyName"), worker.emergencyContactName, "text-detail-emergency")}
                  {infoRow(t("factory-staff.emergencyPhone"), worker.emergencyContactPhone)}
                  {infoRow(t("factory-staff.address"), worker.address, "text-detail-address")}
                  {infoRow(t("factory-staff.city"), worker.city, "text-detail-city")}
                  {infoRow(t("factory-staff.country"), worker.country, "text-detail-country")}
                </PersonInfoCard>

                <PersonInfoCard title={t("factory-staff.employment")} icon={Building}>
                  {infoRow(t("factory-staff.employeeCode"), worker.employeeCode, "text-detail-code")}
                  {infoRow(t("factory-staff.position"), worker.position, "text-detail-position")}
                  {infoRow(t("factory-staff.department"), worker.department, "text-detail-department")}
                  {infoRow(t("factory-staff.dateJoined"), model.formatDate(worker.dateJoined), "text-detail-joined")}
                  {infoRow(
                    t("factory-staff.contractStart"),
                    model.formatDate(worker.contractStartDate),
                    "text-detail-contract-start"
                  )}
                  {infoRow(
                    t("factory-staff.contractEnd"),
                    model.formatDate(worker.contractEndDate),
                    "text-detail-contract-end"
                  )}
                  {infoRow(t("factory-staff.shift"), worker.shiftType, "text-detail-shift")}
                </PersonInfoCard>

                <PersonInfoCard title={t("factory-staff.compensation")} icon={CreditCard}>
                  {infoRow(t("factory-staff.salaryType"), worker.salaryType, "text-detail-salary-type")}
                  {infoRow(t("factory-staff.baseSalary"), fmt(worker.baseSalary), "text-detail-base-salary")}
                  {infoRow(
                    t("factory-staff.transportAllowance"),
                    fmt(worker.transportAllowance),
                    "text-detail-transport-allowance"
                  )}
                  {infoRow(t("factory-staff.perBaleRate"), fmt(worker.perBaleRate), "text-detail-bale-rate")}
                  {infoRow(t("factory-staff.perKgRate"), fmt(worker.perKgRate), "text-detail-kg-rate")}
                  {infoRow(t("factory-staff.overtimeRate"), fmt(worker.overtimeRate), "text-detail-overtime-rate")}
                  {infoRow(t("factory-staff.payFrequency"), worker.payFrequency)}
                  {infoRow(t("factory-staff.paymentMethod"), worker.paymentMethod, "text-detail-payment-method")}
                  {infoRow(t("factory-staff.bankName"), worker.bankName, "text-detail-bank")}
                  {infoRow(t("factory-staff.bankAccount"), worker.bankAccountNumber, "text-detail-bank-account")}
                </PersonInfoCard>
              </div>
              {worker.notes && (
                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.notes")}</p>
                    <p className="text-sm whitespace-pre-wrap" data-testid="text-worker-notes">
                      {worker.notes}
                    </p>
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          )}

          {model.showStatement && (
            <TabsContent value="statement" className="space-y-4">
              <div className="flex justify-end">
                <ReportExportMenu
                  busy={tabs.statementExportBusy}
                  disabled={!model.payrolls?.length}
                  data-testid="button-statement-export"
                  options={[
                    {
                      id: "excel",
                      label: t("factory-staff.excel"),
                      kind: "excel",
                      onSelect: () => tabs.exportStatement("excel"),
                    },
                    { id: "pdf", label: "PDF", kind: "pdf", onSelect: () => tabs.exportStatement("pdf") },
                    {
                      id: "print",
                      label: t("factory-staff.print"),
                      kind: "print",
                      onSelect: () => tabs.exportStatement("print"),
                    },
                  ]}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Card>
                  <CardContent className="p-4 text-center">
                    <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.netBalance")}</p>
                    <p
                      className={`text-xl font-bold ${model.netBalance >= 0 ? "text-success-soft-foreground" : "text-destructive-soft-foreground"}`}
                      data-testid="stat-net-balance"
                    >
                      {fmt(model.netBalance)}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {t("factory-staff.paidBonusOutstandingAdvances")}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 text-center">
                    <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.totalPaid")}</p>
                    <p className="text-xl font-bold text-success-soft-foreground" data-testid="stat-total-paid">
                      {fmt(model.totalPaid)}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{t("factory-staff.salaryOnly")}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 text-center">
                    <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.pending")}</p>
                    <p className="text-xl font-bold text-warning-soft-foreground" data-testid="stat-total-pending">
                      {fmt(model.totalPending)}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{t("factory-staff.unpaidPayrolls")}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 text-center">
                    <p className="text-xs text-muted-foreground mb-1">{t("factory-staff.advancesLeft")}</p>
                    <p
                      className={`text-xl font-bold ${model.advancesLeft > 0 ? "text-destructive-soft-foreground" : "text-muted-foreground"}`}
                      data-testid="stat-advances-left"
                    >
                      {fmt(model.advancesLeft)}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{t("factory-staff.outstandingBalance")}</p>
                  </CardContent>
                </Card>
              </div>

              <FactoryWorkerPayrollHistoryTab model={model} />

              <FactoryWorkerAdvancesHistoryTab model={model} />
            </TabsContent>
          )}

          <FactoryWorkerAdvancesPanel model={model} />

          {model.showAttendance && (
            <TabsContent value="attendance" className="space-y-4">
              <PersonAttendancePanel
                endpoint={`/api/factory/attendance/worker/${worker.id}`}
                personName={worker.fullName}
                kind="worker"
                formatDate={model.formatDate}
              />
            </TabsContent>
          )}

          <FactoryWorkerDocumentsBalesPanel model={model} />
        </Tabs>
      ) : (
        <div className="rounded-md border p-6 text-sm text-muted-foreground">
          {t("factory-staff.noWorkerProfileTabs")}
        </div>
      )}
    </div>
  );
}

function createRenderTabsTrigger({
  t,
  model,
}: {
  t: typeof factoryStaffText;
  model: FactoryWorkerDetailModelProps["model"];
}) {
  return () => (
    <TabsList className="mb-4" aria-label={t("factory-staff.factoryWorkerDetails")}>
      {model.showProfile && (
        <TabsTrigger value="profile" data-testid="tab-profile">
          {t("factory-staff.profile")}
        </TabsTrigger>
      )}
      {model.showStatement && (
        <TabsTrigger value="statement" data-testid="tab-statement">
          {t("factory-staff.statement")}
        </TabsTrigger>
      )}
      {model.showAdvances && (
        <TabsTrigger value="advances" data-testid="tab-advances">
          {t("factory-staff.advances")}
        </TabsTrigger>
      )}
      {model.showAttendance && (
        <TabsTrigger value="attendance" data-testid="tab-attendance">
          {t("factory-staff.attendance2")}
        </TabsTrigger>
      )}
      {model.showBales && (
        <TabsTrigger value="bales" data-testid="tab-bales">
          {t("factory-staff.bales")}
        </TabsTrigger>
      )}
      {model.showDocuments && (
        <TabsTrigger value="documents" data-testid="tab-documents">
          {t("factory-staff.documents")}
        </TabsTrigger>
      )}
    </TabsList>
  );
}
