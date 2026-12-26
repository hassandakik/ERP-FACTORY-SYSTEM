import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { ArrowDown, ArrowUp, Folder, GripVertical, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErpField, ErpFormActions, ErpPendingButton, ErpConfirmDialog } from "@/erp-core";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { moveNode, type AccountDisplayNode } from "./DisplayAccountGroupsHelpers";
import { useDisplayAccountGroupsState } from "./useDisplayAccountGroupsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";
export type { AccountDisplayNode, AccountDisplayLayout } from "./DisplayAccountGroupsHelpers";

// Phones: the name and its #id take the first line; the group picker and arrows wrap below
// instead of squeezing the name to a few characters per line.
const ROW_NAME_CLASSES = "text-sm min-w-0 flex-1 break-words max-sm:basis-[calc(100%-4rem)]";
const GROUP_PICKER_CLASSES = "w-40 h-8 text-xs max-sm:w-auto max-sm:flex-1";

export default function DisplayAccountGroups() {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  const {
    selectedCompany,
    canEditLayout,
    nodes,
    newName,
    setNewName,
    renameKey,
    setRenameKey,
    renameDraft,
    setRenameDraft,
    removeKey,
    setRemoveKey,
    search,
    setSearch,
    setDraggedKey,
    dirty,
    layoutError,
    loadingLayout,
    refetchLayout,
    loadingAccounts,
    accountMap,
    groups,
    orderedRoot,
    groupItems,
    mutate,
    save,
    createGroup,
    renameGroup,
    applyRename,
    deleteGroup,
    applyDelete,
    reorderOne,
    drop,
    groupName,
  } = useDisplayAccountGroupsState();

  const renderRow = (item: AccountDisplayNode, depth = 0) => {
    const account = item.type === "ledger" ? accountMap.get(item.key) : undefined;
    const isGroup = item.type === "group";
    const displayName = isGroup ? groupName(item) : account?.name || item.key;
    const matchesGroupSearchDisplayName = () =>
      !isGroup &&
      search &&
      !displayName.toLowerCase().includes(search.toLowerCase()) &&
      !account?.code?.toLowerCase().includes(search.toLowerCase());
    if (matchesGroupSearchDisplayName()) return null;
    return (
      <div
        key={item.key}
        draggable={canEditLayout}
        onDragStart={(e) => {
          setDraggedKey(item.key);
          e.dataTransfer.setData("text/plain", item.key);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => setDraggedKey(null)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          drop(item.key, item.parentKey);
        }}
        className={`flex flex-wrap items-center gap-2 border-b last:border-b-0 px-3 py-2 ${isGroup ? "bg-muted/40 font-semibold" : ""} ${depth ? "ps-9" : ""}`}
        data-testid={`display-layout-${item.key}`}
      >
        <GripVertical
          className="h-4 w-4 text-muted-foreground shrink-0 cursor-grab max-sm:hidden pointer-coarse:hidden"
          aria-hidden="true"
        />
        {isGroup && <Folder className="h-4 w-4 text-primary shrink-0" />}
        <span className={ROW_NAME_CLASSES}>{displayName}</span>
        {account && <span className="shrink-0 text-xs text-muted-foreground">#{account.id}</span>}
        {isGroup ? (
          <>
            <span className="text-xs text-muted-foreground">
              {tNode("accounts.accounts", { count: groupItems(item.key).length })}
            </span>
            {canEditLayout && (
              <Button size="sm" variant="outline" onClick={() => renameGroup(item.key)}>
                {t("accounts.rename")}
              </Button>
            )}
            {canEditLayout && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={t("accounts.removeGroup", { displayName: String(displayName) })}
                onClick={() => deleteGroup(item.key)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </>
        ) : (
          <Select
            value={item.parentKey || "ungrouped"}
            disabled={!canEditLayout}
            onValueChange={(v) => mutate(moveNode(nodes, item.key, v === "ungrouped" ? null : v))}
          >
            <SelectTrigger
              className={GROUP_PICKER_CLASSES}
              aria-label={t("accounts.group", { displayName: String(displayName) })}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ungrouped">{t("accounts.ungrouped")}</SelectItem>
              {groups.map((g) => (
                <SelectItem key={g.key} value={g.key}>
                  {g.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {canEditLayout && (
          <>
            <Button
              size="icon"
              variant="ghost"
              aria-label={t("accounts.moveUp", { displayName: String(displayName) })}
              onClick={() => reorderOne(item.key, -1)}
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label={t("accounts.moveDown", { displayName: String(displayName) })}
              onClick={() => reorderOne(item.key, 1)}
            >
              <ArrowDown className="h-4 w-4" />
            </Button>
          </>
        )}
      </div>
    );
  };

  return (
    <div data-testid="account-display-groups-root" className="p-4 md:p-6 space-y-4 min-w-0 w-full">
      <div>
        <h2 className="text-lg font-semibold">{t("accounts.displayOnlyAccount")}</h2>
        <p className="text-sm text-muted-foreground">{t("accounts.dragGroupsAccounts")}</p>
      </div>
      {layoutError ? (
        <p role="alert" className="text-sm text-destructive">
          {(layoutError as Error).message}
          <ErrorHelpButton />
        </p>
      ) : loadingLayout || loadingAccounts ? (
        <LoadingState title={t("accounts.loadingLayout")} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {canEditLayout && (
              <>
                <NewDisplayGroupSection newName={newName} setNewName={setNewName} createGroup={createGroup} />
              </>
            )}
            <Button
              variant="outline"
              size="sm"
              data-testid="button-refresh-display-account-layout"
              disabled={dirty || !selectedCompany}
              onClick={() => {
                void refetchLayout();
                void queryClient.invalidateQueries({
                  queryKey: ["/api/ledger-accounts/display-group-picker", selectedCompany?.id],
                });
              }}
            >
              <RefreshCw className="h-4 w-4 me-1" /> {t("accounts.refreshLayout")}
            </Button>
            {canEditLayout && (
              <>
                <Button
                  variant="outline"
                  data-testid="button-create-group"
                  onClick={createGroup}
                  disabled={!newName.trim()}
                >
                  <Plus className="h-4 w-4 me-1" /> {t("accounts.newDisplayGroup")}
                </Button>
                <ErpPendingButton
                  onClick={() => save.mutate()}
                  disabled={!dirty}
                  pending={save.isPending}
                  pendingLabel="Saving…"
                  className="ms-auto"
                >
                  <Save className="h-4 w-4 me-1" />
                  {t("accounts.saveAllUsers")}
                </ErpPendingButton>
              </>
            )}
          </div>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("accounts.findAccountLayout")}
            className="max-w-lg"
          />
          <div className="rounded-lg border overflow-hidden">
            {orderedRoot.map((item) => (
              <div key={item.key}>
                {renderRow(item)}
                {item.type === "group" && groupItems(item.key).map((child) => renderRow(child, 1))}
              </div>
            ))}
            {nodes.length === 0 && (
              <EmptyState title={t("accounts.noLedgerAccountsYet")} className="rounded-none border-0" />
            )}
          </div>
          {dirty && <p className="text-sm text-warning-soft-foreground">{t("accounts.unsavedChangesClick")}</p>}
        </>
      )}

      <Dialog open={renameKey !== null} onOpenChange={(open) => !open && setRenameKey(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("accounts.renameDisplayGroup")}</DialogTitle>
          </DialogHeader>
          <ErpField id="rename-display-group" label={t("accounts.groupNameLabel")} required>
            {(control) => (
              <Input
                {...control}
                value={renameDraft}
                onChange={(event) => setRenameDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    applyRename();
                  }
                }}
                maxLength={120}
                data-testid="input-rename-display-group"
              />
            )}
          </ErpField>
          <ErpFormActions layout="dialog">
            <Button type="button" variant="outline" onClick={() => setRenameKey(null)}>
              {t("accounts.cancel")}
            </Button>
            <ErpPendingButton
              type="button"
              disabled={!renameDraft.trim()}
              onClick={applyRename}
              data-testid="button-confirm-rename-display-group"
            >
              {t("accounts.saveName")}
            </ErpPendingButton>
          </ErpFormActions>
        </DialogContent>
      </Dialog>

      <ErpConfirmDialog
        open={removeKey !== null}
        onOpenChange={(open) => !open && setRemoveKey(null)}
        title={t("accounts.removeDisplayGroup")}
        description={t("accounts.accountsBecome")}
        tone="destructive"
        confirmText="Remove group"
        confirmButtonTestId="button-confirm-remove-display-group"
        onConfirm={applyDelete}
      />
    </div>
  );
}

function NewDisplayGroupSection({
  newName,
  setNewName,
  createGroup,
}: {
  newName: ReturnType<typeof useDisplayAccountGroupsState>["newName"];
  setNewName: ReturnType<typeof useDisplayAccountGroupsState>["setNewName"];
  createGroup: ReturnType<typeof useDisplayAccountGroupsState>["createGroup"];
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <ErpField id="new-display-group" label={t("accounts.newDisplayGroup")} className="min-w-40 flex-1 max-w-sm">
      {(control) => (
        <Input
          {...control}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && createGroup()}
          placeholder={t("accounts.groupNameEG")}
          maxLength={120}
        />
      )}
    </ErpField>
  );
}
