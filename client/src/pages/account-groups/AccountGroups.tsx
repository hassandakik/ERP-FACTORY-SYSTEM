import DisplayAccountGroups from "../accounts/DisplayAccountGroups";
import { useState } from "react";
import { FormSelectField, FormTextField } from "@/components/form-dialog/FormDialogFields";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { ErpConfirmDialog } from "@/erp-core";
import { Layers } from "lucide-react";
import { useLegacyAccountGroupsState } from "./useLegacyAccountGroupsState";
import { LegacyAccountGroupsSection } from "./LegacyAccountGroupsSection";
import { LegacyAccountGroupsDialog } from "./LegacyAccountGroupsDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";
import { FormDialog } from "@/components/form-dialog/FormDialog";

const ACCOUNT_TYPES = [
  "Asset",
  "Liability",
  "Equity",
  "Income",
  "Expense",
  "Bank",
  "Cash",
  "Indirect Expense",
  "Direct Expense",
  "Government Taxes",
  "Loans",
  "Duty Agent",
  "Transporter Agent",
  "Accounts Payable",
  "Profit",
] as const;

function LegacyAccountGroups() {
  const { t: mt } = useModuleTranslation(accountsCatalog);
  const {
    addForm,
    createForm,
    renameForm,
    accountSearch,
    addAccountsOpen,
    assignMutation,
    childCount,
    childrenOfSelected,
    createGroupMutation,
    createOpen,
    dissolveConfirmId,
    dissolveMutation,
    eligibleToAdd,
    filteredGroups,
    groupSearch,
    handleAssignAccounts,
    handleCreateGroup,
    isLoading,
    removeMutation,
    renameMutation,
    renameName,
    renameOpen,
    selectedGroup,
    selectedGroupId,
    selectedToAdd,
    setAccountSearch,
    setAddAccountsOpen,
    setCreateOpen,
    setDissolveConfirmId,
    setGroupSearch,
    setRenameName,
    setRenameOpen,
    setSelectedGroupId,
    setSelectedToAdd,
    toggleSelectToAdd,
  } = useLegacyAccountGroupsState();
  const { newGroupName, newGroupType } = createForm.watch();
  const submitRename = async () => {
    if (selectedGroup) await renameMutation.mutateAsync({ id: selectedGroup.id, name: renameName.trim() });
  };

  return (
    <div className="min-h-dvh bg-background max-md:min-h-full">
      {/* Below md the group list is a bounded pane above the detail pane. */}
      <LegacyAccountGroupsSection
        childCount={childCount}
        childrenOfSelected={childrenOfSelected}
        filteredGroups={filteredGroups}
        groupSearch={groupSearch}
        isLoading={isLoading}
        removeMutation={removeMutation}
        selectedGroup={selectedGroup}
        selectedGroupId={selectedGroupId}
        setAccountSearch={setAccountSearch}
        setAddAccountsOpen={setAddAccountsOpen}
        setCreateOpen={setCreateOpen}
        setDissolveConfirmId={setDissolveConfirmId}
        setGroupSearch={setGroupSearch}
        setRenameName={setRenameName}
        setRenameOpen={setRenameOpen}
        setSelectedGroupId={setSelectedGroupId}
        setSelectedToAdd={setSelectedToAdd}
      />

      {/* Create Group Dialog */}
      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={mt("accounts.createAccountGroup")}
        form={createForm}
        resetValues={() => createForm.getValues()}
        onSubmit={handleCreateGroup}
        submit={{
          label: mt("accounts.createGroup"),
          pendingLabel: mt("accounts.creating"),
          disabled: !newGroupName.trim() || !newGroupType,
          testId: "button-confirm-create-group",
        }}
        pending={createGroupMutation.isPending}
        cancel={{ label: mt("accounts.cancel") }}
        otherErrors="caller"
      >
        <FormTextField
          control={createForm.control}
          name="newGroupName"
          label={mt("accounts.groupName")}
          required
          testId="input-group-name"
          inputProps={{ placeholder: mt("accounts.eGFixedAssets") }}
        />
        <FormSelectField
          control={createForm.control}
          name="newGroupType"
          label={mt("accounts.accountType")}
          required
          testId="select-group-type"
          placeholder={mt("accounts.selectAccountType")}
          options={ACCOUNT_TYPES.map((type) => ({ value: type, label: type }))}
        />
      </FormDialog>

      {/* Rename Dialog */}
      <FormDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title={mt("accounts.renameGroup")}
        form={renameForm}
        resetValues={() => renameForm.getValues()}
        onSubmit={submitRename}
        submit={{
          label: mt("accounts.save"),
          pendingLabel: mt("accounts.saving"),
          disabled: !renameName.trim(),
          testId: "button-confirm-rename",
        }}
        pending={renameMutation.isPending}
        cancel={{ label: mt("accounts.cancel") }}
        otherErrors="caller"
      >
        <FormTextField
          control={renameForm.control}
          name="renameName"
          label={mt("accounts.groupName")}
          required
          testId="input-rename-group"
        />
      </FormDialog>

      {/* Add Accounts Dialog */}
      <LegacyAccountGroupsDialog
        addForm={addForm}
        accountSearch={accountSearch}
        addAccountsOpen={addAccountsOpen}
        assignMutation={assignMutation}
        eligibleToAdd={eligibleToAdd}
        handleAssignAccounts={handleAssignAccounts}
        selectedGroup={selectedGroup}
        selectedGroupId={selectedGroupId}
        selectedToAdd={selectedToAdd}
        setAccountSearch={setAccountSearch}
        setAddAccountsOpen={setAddAccountsOpen}
        toggleSelectToAdd={toggleSelectToAdd}
      />

      {/* Shared ERP destructive confirmation. Reuses the existing guarded mutation. */}
      <ErpConfirmDialog
        open={dissolveConfirmId !== null}
        onOpenChange={(open) => {
          if (!open) setDissolveConfirmId(null);
        }}
        title={mt("accounts.dissolveGroup")}
        description={mt("accounts.unlinkAccountSGroup", {
          value: dissolveConfirmId ? childCount(dissolveConfirmId) : 0,
        })}
        tone="destructive"
        confirmText={mt("accounts.dissolveGroup2")}
        confirmButtonTestId="button-confirm-dissolve"
        loading={dissolveMutation.isPending}
        onConfirm={async () => {
          if (dissolveConfirmId === null) return;
          await dissolveMutation.mutateAsync(dissolveConfirmId);
        }}
      />
    </div>
  );
}

/** New presentation-only groups are the default; keep old ledger parent trees
 * accessible explicitly for existing installations without migrating their data. */
export default function AccountGroups() {
  const { t: mt } = useModuleTranslation(accountsCatalog);
  const [mode, setMode] = useState<"display" | "ledger">("display");
  return (
    <div>
      <div className="px-4 pt-4 md:px-6">
        <PageHeader
          title={mt("accounts.accountGroups")}
          subtitle={mt("accounts.groupLedgerAccountsTogether")}
          icon={<Layers className="h-5 w-5" />}
        >
          <Button
            variant={mode === "display" ? "default" : "outline"}
            onClick={() => setMode("display")}
            data-testid="button-mode-display-groups"
          >
            {mt("accounts.displayGroupsNo")}
          </Button>
          <Button
            variant={mode === "ledger" ? "default" : "outline"}
            onClick={() => setMode("ledger")}
            data-testid="button-mode-ledger-groups"
          >
            {mt("accounts.legacyLedger")}
          </Button>
        </PageHeader>
      </div>
      {mode === "display" ? (
        <DisplayAccountGroups />
      ) : (
        <div>
          <p className="mx-4 mt-3 text-sm text-warning-soft-foreground">{mt("accounts.legacyLedgerParent")}</p>
          <LegacyAccountGroups />
        </div>
      )}
    </div>
  );
}
