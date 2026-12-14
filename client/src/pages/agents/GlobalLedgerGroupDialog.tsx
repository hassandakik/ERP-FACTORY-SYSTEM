import { useState } from "react";
import { z } from "zod";
import { Pencil, Plus, Trash2 } from "lucide-react";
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

interface Props {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  groups: GlobalLedgerGroup[];
  busy: boolean;
  onChangeGroup: (change: GlobalLedgerGroupAction) => Promise<void>;
}

const groupNameSchema = z.object({ name: requiredText().pipe(z.string().max(80, "Use 80 characters or fewer.")) });
type GroupNameValues = z.infer<typeof groupNameSchema>;

/** Name form for a new group, or for renaming `editing`; closes after the shared change is saved. */
function GroupNameDialog({
  editing,
  open,
  onOpenChange,
  busy,
  onChangeGroup,
}: {
  editing: GlobalLedgerGroup | null;
  open: boolean;
  onOpenChange: (value: boolean) => void;
  busy: boolean;
  onChangeGroup: Props["onChangeGroup"];
}) {
  const form = useFormDialogForm<GroupNameValues>(groupNameSchema, { name: "" });
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      title={editing ? "Rename group" : "Add group"}
      description="Groups are shared with other authorized users."
      resetValues={() => ({ name: editing?.name ?? "" })}
      onSubmit={async ({ name }) => {
        await onChangeGroup(
          editing
            ? { action: "rename", groupId: editing.id, name: name.trim() }
            : { action: "create", name: name.trim() }
        );
        onOpenChange(false);
      }}
      pending={busy}
      submitLabel={editing ? "Save" : "Add group"}
      contentClassName="max-w-md"
      submitTestId="button-save-global-ledger-group"
    >
      <FormTextField
        control={form.control}
        name="name"
        label={editing ? "Group name" : "New group name"}
        required
        testId="input-global-ledger-group-name"
        inputProps={{ maxLength: 80, placeholder: "e.g. Transport agents" }}
      />
    </FormDialog>
  );
}

export function GlobalLedgerGroupDialog({ open, onOpenChange, groups, busy, onChangeGroup }: Props) {
  const [nameDialog, setNameDialog] = useState<{ editing: GlobalLedgerGroup | null } | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!busy) onOpenChange(value);
      }}
    >
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Global Ledger account groups</DialogTitle>
          <DialogDescription>
            Groups are shared with other authorized users. Deleting a group does not remove its accounts from the
            ledger.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <Button type="button" disabled={busy} onClick={() => setNameDialog({ editing: null })}>
            <Plus className="h-4 w-4" />
            Add group
          </Button>
          <div className="divide-y rounded-lg border">
            {groups.length === 0 && <p className="p-4 text-sm text-muted-foreground">No groups yet.</p>}
            {groups.map((group) => (
              <div key={group.id} className="flex items-center gap-2 p-3">
                <span className="min-w-0 flex-1 break-words text-sm font-medium">{group.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={busy}
                  aria-label={"Rename " + group.name}
                  onClick={() => setNameDialog({ editing: group })}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
                <ConfirmDialog
                  title="Remove account group"
                  description={"Remove " + group.name + " for all users? Its accounts will move to Ungrouped."}
                  confirmText="Remove group"
                  onConfirm={() => onChangeGroup({ action: "remove", groupId: group.id })}
                  trigger={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={busy}
                      aria-label={"Remove " + group.name}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  }
                />
              </div>
            ))}
          </div>
        </DialogBody>
        <GroupNameDialog
          editing={nameDialog?.editing ?? null}
          open={nameDialog !== null}
          onOpenChange={(value) => {
            if (!value) setNameDialog(null);
          }}
          busy={busy}
          onChangeGroup={onChangeGroup}
        />
      </DialogContent>
    </Dialog>
  );
}
