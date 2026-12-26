import DisplayAccountGroups from "../accounts/DisplayAccountGroups";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/PageHeader";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErpField, ErpFormActions, ErpPendingButton, ErpConfirmDialog } from "@/erp-core";
import { Layers } from "lucide-react";
import { useLegacyAccountGroupsState } from "./useLegacyAccountGroupsState";
import { LegacyAccountGroupsSection } from "./LegacyAccountGroupsSection";
import { LegacyAccountGroupsDialog } from "./LegacyAccountGroupsDialog";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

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
    isErp,
    isLoading,
    newGroupName,
    newGroupType,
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
    setNewGroupName,
    setNewGroupType,
    setRenameName,
    setRenameOpen,
    setSelectedGroupId,
    setSelectedToAdd,
    toggleSelectToAdd,
  } = useLegacyAccountGroupsState();
  const submitRename = () => selectedGroup && renameMutation.mutate({ id: selectedGroup.id, name: renameName.trim() });

  return (
    <div className="min-h-dvh bg-background max-md:min-h-full">
      <div className={isErp ? "border-b border-transparent px-6 pt-4 max-md:px-3" : "border-b px-6 py-4 max-md:px-3"}>
        {isErp ? (
          <PageHeader
            title={mt("accounts.accountGroups")}
            subtitle={mt("accounts.groupLedgerAccountsTogether")}
            icon={<Layers className="h-5 w-5 text-primary" />}
          />
        ) : (
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-primary shrink-0" />
            <PageHeader title={mt("accounts.accountGroups")} />
            <p className="text-sm text-muted-foreground ms-2 hidden sm:block">{mt("accounts.groupLedgerAccounts")}</p>
          </div>
        )}
      </div>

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
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{mt("accounts.createAccountGroup")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <ErpField id="group-name" label={mt("accounts.groupName")} required>
              {(control) => (
                <Input
                  {...control}
                  placeholder={mt("accounts.eGFixedAssets")}
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleCreateGroup()}
                  data-testid="input-group-name"
                />
              )}
            </ErpField>
            <GroupTypeSection newGroupType={newGroupType} setNewGroupType={setNewGroupType} />
          </div>
          <ErpFormActions layout="dialog">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {mt("accounts.cancel")}
            </Button>
            <ErpPendingButton
              onClick={handleCreateGroup}
              disabled={!newGroupName.trim() || !newGroupType}
              pending={createGroupMutation.isPending}
              pendingLabel={mt("accounts.creating")}
              data-testid="button-confirm-create-group"
            >
              {mt("accounts.createGroup")}
            </ErpPendingButton>
          </ErpFormActions>
        </DialogContent>
      </Dialog>

      {/* Rename Dialog */}
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{mt("accounts.renameGroup")}</DialogTitle>
          </DialogHeader>
          <ErpField id="rename-group" label={mt("accounts.groupName")} className="py-2" required>
            {(control) => (
              <Input
                {...control}
                value={renameName}
                onChange={(e) => setRenameName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && renameName.trim() && submitRename()}
                data-testid="input-rename-group"
              />
            )}
          </ErpField>
          <ErpFormActions layout="dialog">
            <Button variant="outline" onClick={() => setRenameOpen(false)}>
              {mt("accounts.cancel")}
            </Button>
            <ErpPendingButton
              onClick={submitRename}
              disabled={!renameName.trim()}
              pending={renameMutation.isPending}
              pendingLabel={mt("accounts.saving")}
              data-testid="button-confirm-rename"
            >
              {mt("accounts.save")}
            </ErpPendingButton>
          </ErpFormActions>
        </DialogContent>
      </Dialog>

      {/* Add Accounts Dialog */}
      <LegacyAccountGroupsDialog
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

function GroupTypeSection({
  newGroupType,
  setNewGroupType,
}: {
  newGroupType: ReturnType<typeof useLegacyAccountGroupsState>["newGroupType"];
  setNewGroupType: ReturnType<typeof useLegacyAccountGroupsState>["setNewGroupType"];
}) {
  const { t: mt } = useModuleTranslation(accountsCatalog);
  return (
    <ErpField id="group-type" label={mt("accounts.accountType")} required>
      {(control) => (
        <Select value={newGroupType} onValueChange={setNewGroupType}>
          <SelectTrigger {...control} data-testid="select-group-type">
            <SelectValue placeholder={mt("accounts.selectAccountType")} />
          </SelectTrigger>
          <SelectContent>
            {ACCOUNT_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </ErpField>
  );
}

/** New presentation-only groups are the default; keep old ledger parent trees
 * accessible explicitly for existing installations without migrating their data. */
export default function AccountGroups() {
  const { t: mt } = useModuleTranslation(accountsCatalog);
  const [mode, setMode] = useState<"display" | "ledger">("display");
  return (
    <div>
      <div className="flex flex-wrap gap-2 px-4 pt-4">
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
