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

export default function FactoryInsurance() {
  const {
    canClearInsurance,
    deleteMember,
    deleteMutation,
    ecAmount,
    ecCrId,
    ecCrOpen,
    ecCrRef,
    ecCrSearch,
    ecDate,
    ecDrId,
    ecDrOpen,
    ecDrRef,
    ecDrSearch,
    ecNotes,
    editMember,
    extraChargesMutation,
    filteredMembers,
    visibleMembers,
    columnRules,
    formatDisplayDate,
    genMonth,
    genYear,
    generateMutation,
    includeInactive,
    insExpenseBalance,
    insuranceExpenseAccount,
    isError,
    isLoading,
    ledgerAccounts,
    members,
    membersError,
    recordChanges,
    search,
    selectedCompany,
    setDeleteMember,
    setEcAmount,
    setEcCrId,
    setEcCrOpen,
    setEcCrSearch,
    setEcDate,
    setEcDrId,
    setEcDrOpen,
    setEcDrSearch,
    setEcNotes,
    setEditMember,
    setGenMonth,
    setGenYear,
    setIncludeInactive,
    setSearch,
    setShowAddDialog,
    setShowClearDialog,
    setShowExtraCharges,
    setShowGenDialog,
    setShowImportDialog,
    setStatementMember,
    showAddDialog,
    showClearDialog,
    showExtraCharges,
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
        setShowExtraCharges={setShowExtraCharges}
        setShowGenDialog={setShowGenDialog}
        setShowAddDialog={setShowAddDialog}
      />

      {/* Stats */}
      <FactoryInsuranceSection
        insExpenseBalance={insExpenseBalance}
        insuranceExpenseAccount={insuranceExpenseAccount}
        stats={stats}
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-white/80 p-3 shadow-sm dark:bg-[hsl(var(--factory-hue)_56%_12%)]/85">
        <SearchField
          placeholder="Search by name, nationality, position..."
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
            Show inactive
          </Label>
        </div>
        {renderInsuranceMembers(filteredMembers, formatDisplayDate)}
      </div>

      {/* Members Table — cosmetic treatment only; all member actions and data sources are unchanged. */}
      {columnRules.controls}
      {columnRules.noMatches && <p className="text-sm text-muted-foreground">No members match the column filters.</p>}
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
            <DialogTitle>Delete Member</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Permanently delete <span className="font-semibold text-foreground">{deleteMember?.name}</span>? This cannot
            be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteMember(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteMember && deleteMutation.mutate(deleteMember.id)}
              disabled={deleteMutation.isPending}
              data-testid="button-confirm-delete"
            >
              {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Extra Charges Dialog */}
      <FactoryInsuranceDialogSection
        ecAmount={ecAmount}
        ecCrId={ecCrId}
        ecCrOpen={ecCrOpen}
        ecCrRef={ecCrRef}
        ecCrSearch={ecCrSearch}
        ecDate={ecDate}
        ecDrId={ecDrId}
        ecDrOpen={ecDrOpen}
        ecDrRef={ecDrRef}
        ecDrSearch={ecDrSearch}
        ecNotes={ecNotes}
        extraChargesMutation={extraChargesMutation}
        ledgerAccounts={ledgerAccounts}
        setEcAmount={setEcAmount}
        setEcCrId={setEcCrId}
        setEcCrOpen={setEcCrOpen}
        setEcCrSearch={setEcCrSearch}
        setEcDate={setEcDate}
        setEcDrId={setEcDrId}
        setEcDrOpen={setEcDrOpen}
        setEcDrSearch={setEcDrSearch}
        setEcNotes={setEcNotes}
        setShowExtraCharges={setShowExtraCharges}
        showExtraCharges={showExtraCharges}
      />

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

function renderInsuranceMembers(
  filteredMembers: ReturnType<typeof useFactoryInsuranceState>["filteredMembers"],
  formatDisplayDate: ReturnType<typeof useFactoryInsuranceState>["formatDisplayDate"]
) {
  return (
    <RowsExportMenu
      title="Insurance Members"
      rows={filteredMembers}
      columns={[
        { header: "Name", value: (m) => m.name },
        { header: "Insurance No.", value: (m) => m.insuranceNumber },
        { header: "Nationality", value: (m) => m.nationality },
        { header: "Position", value: (m) => m.positionWorking },
        { header: "Start Date", value: (m) => formatDisplayDate(m.startDate) },
        { header: "Date of Birth", value: (m) => (m.dob ? formatDisplayDate(m.dob) : null) },
        { header: "Monthly Amount (USD)", value: (m) => parseFloat(m.amount), type: "number" },
        { header: "Status", value: (m) => (m.active ? "Active" : "Inactive") },
      ]}
      resource="factory.payroll"
      size="default"
      data-testid="button-export-insurance-members"
    />
  );
}
