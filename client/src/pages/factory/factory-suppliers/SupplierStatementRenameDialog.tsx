// Extracted from ./SupplierStatement.tsx
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function SupplierStatementRenameDialog({
  showRename,
  setShowRename,
  renameDraft,
  setRenameDraft,
  onRenameSupplier,
  statementSupplierId,
}: {
  showRename: boolean;
  setShowRename: Dispatch<SetStateAction<boolean>>;
  renameDraft: string;
  setRenameDraft: Dispatch<SetStateAction<string>>;
  onRenameSupplier: ((id: number, newName: string) => void) | undefined;
  statementSupplierId: number;
}) {
  return (
    <Dialog open={showRename} onOpenChange={(v) => !v && setShowRename(false)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Rename Supplier</DialogTitle>
        </DialogHeader>
        <Input
          value={renameDraft}
          onChange={(e) => setRenameDraft(e.target.value)}
          placeholder="New name"
          data-testid="input-rename-supplier"
          onKeyDown={(e) => {
            if (e.key === "Enter" && renameDraft.trim()) {
              onRenameSupplier!(statementSupplierId, renameDraft.trim());
              setShowRename(false);
            }
          }}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => setShowRename(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              if (renameDraft.trim()) {
                onRenameSupplier!(statementSupplierId, renameDraft.trim());
                setShowRename(false);
              }
            }}
            disabled={!renameDraft.trim()}
            data-testid="button-confirm-rename"
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
