import { useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { GlobalLedgerGroup, GlobalLedgerGroupAction } from "@shared/globalLedgerPolicy";

interface Props {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  groups: GlobalLedgerGroup[];
  busy: boolean;
  onChangeGroup: (change: GlobalLedgerGroupAction) => Promise<void>;
}

export function GlobalLedgerGroupDialog({ open, onOpenChange, groups, busy, onChangeGroup }: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function submit() {
    if (!name.trim() || busy) return;
    setError(null);
    try {
      await onChangeGroup(editingId ? { action: "rename", groupId: editingId, name: name.trim() } : { action: "create", name: name.trim() });
      setName("");
      setEditingId(null);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to save group."); }
  }
  return (
    <Dialog open={open} onOpenChange={value => { if (!busy) onOpenChange(value); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Global Ledger account groups</DialogTitle>
          <DialogDescription>Groups are shared with other authorized users. Deleting a group does not remove its accounts from the ledger.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); void submit(); }}>
            <label className="min-w-0 flex-1 space-y-1 text-sm font-medium">
              {editingId ? "Rename group" : "New group name"}
              <Input value={name} maxLength={80} onChange={event => setName(event.target.value)} placeholder="e.g. Transport agents" disabled={busy} />
            </label>
            <Button type="submit" disabled={busy || !name.trim()}><Plus className="h-4 w-4" />{editingId ? "Save" : "Add group"}</Button>
            {editingId && <Button variant="ghost" size="icon" type="button" aria-label="Cancel editing group" disabled={busy} onClick={() => { setEditingId(null); setName(""); }}><X className="h-4 w-4" /></Button>}
          </form>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="divide-y rounded-lg border">
            {groups.length === 0 && <p className="p-4 text-sm text-muted-foreground">No groups yet.</p>}
            {groups.map(group => (
              <div key={group.id} className="flex items-center gap-2 p-3">
                <span className="min-w-0 flex-1 break-words text-sm font-medium">{group.name}</span>
                <Button type="button" variant="ghost" size="icon" disabled={busy} aria-label={"Rename " + group.name}
                  onClick={() => { setEditingId(group.id); setName(group.name); setError(null); }}><Pencil className="h-4 w-4" /></Button>
                <ConfirmDialog title="Remove account group" description={"Remove " + group.name + " for all users? Its accounts will move to Ungrouped."}
                  confirmText="Remove group" onConfirm={async () => {
                    await onChangeGroup({ action: "remove", groupId: group.id });
                    if (editingId === group.id) { setEditingId(null); setName(""); }
                  }}
                  trigger={<Button type="button" variant="ghost" size="icon" disabled={busy} aria-label={"Remove " + group.name}><Trash2 className="h-4 w-4" /></Button>} />
              </div>
            ))}
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
