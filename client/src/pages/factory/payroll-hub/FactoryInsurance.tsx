import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { SearchField } from "@/components/ui/search-field";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { MemberFormDialog } from "../factoryinsurance/components/MemberFormDialog";
import { MemberStatementDrawer } from "../factoryinsurance/components/MemberStatementDrawer";
import { InsuranceImportDialog } from "../factoryinsurance/components/InsuranceImportDialog";
import { InsuranceClearDialog } from "../factoryinsurance/components/InsuranceClearDialog";
import { useFactoryInsuranceState } from "./useFactoryInsuranceState";
import { FactoryInsuranceCardSection } from "./FactoryInsuranceCardSection";
import { FactoryInsuranceDialogSection, FactoryInsuranceSection } from "./FactoryInsuranceDialogSection";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { FactoryInsuranceToolbar } from "./FactoryInsuranceToolbar";
import { FactoryInsuranceGenerateDialog } from "./FactoryInsuranceGenerateDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryPayrollCatalog, factoryPayrollText } from "@/i18n/catalog/factory-payroll";

export default function FactoryInsurance() {
  const { t } = useModuleTranslation(factoryPayrollCatalog);
  const {
    canClearInsurance,
    deleteMember,
    deleteMutation,
    editMember,
    extraCharges,
    filteredMembers,
    visibleMembers,
    columnRules,
    formatDisplayDate,
    genMonth,
    genYear,
    generateMutation,
    includeInactive,
    isError,
    isLoading,
    members,
    membersError,
    recordChanges,
    search,
    selectedCompany,
    setDeleteMember,
    setEditMember,
    setGenMonth,
    setGenYear,
    setIncludeInactive,
    setSearch,
    setShowAddDialog,
    setShowClearDialog,
    setShowGenDialog,
    setShowImportDialog,
    setStatementMember,
    showAddDialog,
    showClearDialog,
    showGenDialog,
    showImportDialog,
    statementMember,
    stats,
    toggleMutation,
  } = useFactoryInsuranceState();

  return (
    <div className="space-y-5 px-3 pb-6 pt-3 sm:px-6 sm:pt-5">
      {/* Payroll hub "Insurance" tab: the hub PageHeader titles the page; keep the actions only. */}
      <FactoryInsuranceToolbar
        recordChanges={recordChanges}
        canClearInsurance={canClearInsurance}
        setShowClearDialog={setShowClearDialog}
        setShowImportDialog={setShowImportDialog}
        setShowExtraCharges={extraCharges.setShowExtraCharges}
        setShowGenDialog={setShowGenDialog}
        setShowAddDialog={setShowAddDialog}
      />

      {/* Stats */}
      <FactoryInsuranceSection
        insExpenseBalance={extraCharges.insExpenseBalance}
        insuranceExpenseAccount={extraCharges.insuranceExpenseAccount}
        stats={stats}
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-white/80 p-3 shadow-sm dark:bg-[hsl(var(--factory-hue)_56%_12%)]/85">
        <SearchField
          placeholder={t("factory-payroll.searchByNameNationality")}
          value={search}
          onValueChange={setSearch}
          wrapperClassName="min-w-[220px] flex-1"
          className="h-11 rounded-xl border-border bg-muted"
          data-testid="input-search"
        />
        <div className="flex items-center gap-2 rounded-xl px-2 py-1">
          <Switch
            id="show-inactive"
            checked={includeInactive}
            onCheckedChange={setIncludeInactive}
            data-testid="switch-show-inactive"
          />
          <Label htmlFor="show-inactive" className="text-sm cursor-pointer">
            {t("factory-payroll.showInactive")}
          </Label>
        </div>
        {renderInsuranceMembers(filteredMembers, formatDisplayDate)}
      </div>

      {/* Members Table — cosmetic treatment only; all member actions and data sources are unchanged. */}
      {columnRules.controls}
      {columnRules.noMatches && (
        <p className="text-sm text-muted-foreground">{t("factory-payroll.noMembersMatchThe")}</p>
      )}
      <FactoryInsuranceCardSection
        filteredMembers={visibleMembers}
        formatDisplayDate={formatDisplayDate}
        isError={isError}
        isLoading={isLoading}
        members={members}
        membersError={membersError}
        recordChanges={recordChanges}
        setDeleteMember={setDeleteMember}
        setEditMember={setEditMember}
        setStatementMember={setStatementMember}
        toggleMutation={toggleMutation}
      />

      {/* Member Statement Drawer */}
      {statementMember && <MemberStatementDrawer member={statementMember} onClose={() => setStatementMember(null)} />}

      <InsuranceImportDialog open={showImportDialog} onClose={() => setShowImportDialog(false)} />
      <InsuranceClearDialog
        open={showClearDialog}
        companyName={selectedCompany?.name}
        onClose={() => setShowClearDialog(false)}
      />

      {/* Add / Edit Member Dialog */}
      {(showAddDialog || editMember) && (
        <MemberFormDialog
          open={showAddDialog || !!editMember}
          onClose={() => {
            setShowAddDialog(false);
            setEditMember(null);
          }}
          existing={editMember}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteMember} onOpenChange={(v) => !v && setDeleteMember(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("factory-payroll.deleteMember")}</DialogTitle>
          </DialogHeader>
          <PermanentlyDeleteThisCannotNote deleteMember={deleteMember} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteMember(null)}>
              {t("factory-payroll.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteMember && deleteMutation.mutate(deleteMember.id)}
              disabled={deleteMutation.isPending}
              data-testid="button-confirm-delete"
            >
              {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : t("factory-payroll.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Extra Charges Dialog */}
      <FactoryInsuranceDialogSection extraCharges={extraCharges} />

      {/* Generate Entries Dialog */}
      <FactoryInsuranceGenerateDialog
        showGenDialog={showGenDialog}
        setShowGenDialog={setShowGenDialog}
        genMonth={genMonth}
        setGenMonth={setGenMonth}
        genYear={genYear}
        setGenYear={setGenYear}
        generateMutation={generateMutation}
      />
    </div>
  );
}

function PermanentlyDeleteThisCannotNote({
  deleteMember,
}: {
  deleteMember: ReturnType<typeof useFactoryInsuranceState>["deleteMember"];
}) {
  const { tNode } = useModuleTranslation(factoryPayrollCatalog);
  return (
    <p className="text-sm text-muted-foreground">
      {tNode("factory-payroll.permanentlyDeleteThisCannot", {
        name: <span className="font-semibold text-foreground">{deleteMember?.name}</span>,
      })}
    </p>
  );
}

function renderInsuranceMembers(
  filteredMembers: ReturnType<typeof useFactoryInsuranceState>["filteredMembers"],
  formatDisplayDate: ReturnType<typeof useFactoryInsuranceState>["formatDisplayDate"]
) {
  return (
    <RowsExportMenu
      title={factoryPayrollText("factory-payroll.insuranceMembers")}
      rows={filteredMembers}
      columns={[
        { header: factoryPayrollText("factory-payroll.name"), value: (m) => m.name },
        { header: factoryPayrollText("factory-payroll.insuranceNo"), value: (m) => m.insuranceNumber },
        { header: factoryPayrollText("factory-payroll.nationality"), value: (m) => m.nationality },
        { header: factoryPayrollText("factory-payroll.position"), value: (m) => m.positionWorking },
        { header: factoryPayrollText("factory-payroll.startDate"), value: (m) => formatDisplayDate(m.startDate) },
        {
          header: factoryPayrollText("factory-payroll.dateOfBirth"),
          value: (m) => (m.dob ? formatDisplayDate(m.dob) : null),
        },
        {
          header: factoryPayrollText("factory-payroll.monthlyAmountUsd"),
          value: (m) => parseFloat(m.amount),
          type: "number",
        },
        {
          header: factoryPayrollText("factory-payroll.status"),
          value: (m) =>
            m.active ? factoryPayrollText("factory-payroll.active") : factoryPayrollText("factory-payroll.inactive"),
        },
      ]}
      resource="factory.payroll"
      size="default"
      data-testid="button-export-insurance-members"
    />
  );
}
