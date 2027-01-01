import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { z } from "zod";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FormDialog } from "@/components/form-dialog/FormDialog";
import { FormTextField } from "@/components/form-dialog/FormDialogFields";
import { requiredText } from "@/components/form-dialog/formSchemas";
import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import type { GlobalLedgerGroup, GlobalLedgerGroupAction } from "@shared/globalLedgerPolicy";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { agentsText, agentsCatalog } from "@/i18n/catalog/agents";

interface Props {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  groups: GlobalLedgerGroup[];
  busy: boolean;
  onChangeGroup: (change: GlobalLedgerGroupAction) => Promise<void>;
}

/** Which group the name dialog edits: `group` null adds a new one. */
type Editing = { group: GlobalLedgerGroup | null } | null;

const groupNameSchema = z.object({
  name: requiredText().pipe(z.string().max(80, { error: () => agentsText("agents.use80CharactersOrFewer") })),
});

function GroupNameDialog({
  editing,
  onClose,
  busy,
  onChangeGroup,
}: {
  editing: Editing;
  onClose: () => void;
  busy: boolean;
  onChangeGroup: Props["onChangeGroup"];
}) {
  const { t } = useModuleTranslation(agentsCatalog);
  const form = useFormDialogForm(groupNameSchema, { name: "" });
  const group = editing?.group ?? null;
  return (
    <FormDialog
      open={editing !== null}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
      form={form}
      resetValues={{ name: group?.name ?? "" }}
      title={group ? t("agents.renameGroup") : t("agents.newGroup")}
      onSubmit={async ({ name }) => {
        await onChangeGroup(group ? { action: "rename", groupId: group.id, name } : { action: "create", name });
        onClose();
      }}
      pending={busy}
      submit={{
        label: group ? t("agents.save") : t("agents.addGroup"),
        pendingLabel: t("agents.saving"),
        testId: "button-save-global-ledger-group",
      }}
    >
      <FormTextField
        control={form.control}
        name="name"
        label={group ? t("agents.groupName") : t("agents.newGroupName")}
        required
        testId="input-global-ledger-group-name"
        inputProps={{ maxLength: 80, placeholder: t("agents.eGTransportAgents"), autoFocus: true }}
      />
    </FormDialog>
  );
}

export function GlobalLedgerGroupDialog({ open, onOpenChange, groups, busy, onChangeGroup }: Props) {
  const { t } = useModuleTranslation(agentsCatalog);
  const [editing, setEditing] = useState<Editing>(null);
  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!busy) onOpenChange(value);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("agents.globalLedgerAccount")}</DialogTitle>
            <DialogDescription>{t("agents.groupsSharedOther")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <Button
              type="button"
              disabled={busy}
              onClick={() => setEditing({ group: null })}
              data-testid="button-add-global-ledger-group"
            >
              <Plus className="h-4 w-4" />
              {t("agents.addGroup")}
            </Button>
            <div className="divide-y rounded-lg border">
              {groups.length === 0 && <p className="p-4 text-sm text-muted-foreground">{t("agents.noGroupsYet")}</p>}
              {groups.map((group) => (
                <div key={group.id} className="flex items-center gap-2 p-3">
                  <span className="min-w-0 flex-1 break-words text-sm font-medium">{group.name}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    aria-label={agentsText("agents.renameName", { name: group.name })}
                    onClick={() => setEditing({ group })}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <ConfirmDialog
                    title={t("agents.removeAccountGroup")}
                    description={agentsText("agents.removeNameForAllUsers", { name: group.name })}
                    confirmText={t("agents.removeGroup")}
                    onConfirm={() => onChangeGroup({ action: "remove", groupId: group.id })}
                    trigger={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={busy}
                        aria-label={agentsText("agents.removeName", { name: group.name })}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    }
                  />
                </div>
              ))}
            </div>
          </DialogBody>
        </DialogContent>
      </Dialog>
      <GroupNameDialog editing={editing} onClose={() => setEditing(null)} busy={busy} onChangeGroup={onChangeGroup} />
    </>
  );
}
