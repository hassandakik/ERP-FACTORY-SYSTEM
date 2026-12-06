import { useState } from "react";
import { Boxes } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useSackOperatorAccess } from "./useSackOperatorAccess";
import { RetailSackOffloadDialog } from "./RetailSackOffloadDialog";
import { useSackManagement } from "./useSackManagement";
import { SackDraftSection, SavedSacksSection } from "./SackIntakeSections";
import { SackReceiptDetails } from "./SackReceiptDetails";
export function RetailSackManagementButton({ companyId }: { companyId: number }) {
  const access = useSackOperatorAccess(companyId);
  const [open, setOpen] = useState(false);
  if (!access.intake) return null;
  return (
    <>
      <Button variant="outline" className="h-11 gap-2" onClick={() => setOpen(true)}>
        <Boxes className="h-4 w-4" /> Sack Management
      </Button>
      {open && (
        <RetailSackManagement key={companyId} companyId={companyId} access={access} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

function RetailSackManagement({
  companyId,
  access,
  onClose,
}: {
  companyId: number;
  access: ReturnType<typeof useSackOperatorAccess>;
  onClose: () => void;
}) {
  const model = useSackManagement(companyId, access);
  const { active, selected, offloadSack, setOffloadSack, locations } = model;
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !model.busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Sack Management</DialogTitle>
          <DialogDescription>
            Register incoming sacks and reopen saved intakes. Drafts do not post stock or supplier balances.
          </DialogDescription>
        </DialogHeader>
        {!active ? (
          <p role="alert">Company changed. Close and reopen this window.</p>
        ) : (
          <>
            <SackDraftSection model={model} />
            <SavedSacksSection model={model} />
            {selected !== null && <SackReceiptDetails model={model} />}
          </>
        )}
      </DialogContent>
      {offloadSack !== null && (
        <RetailSackOffloadDialog
          key={companyId + ":" + offloadSack}
          companyId={companyId}
          sackIds={[offloadSack]}
          locations={locations.data ?? []}
          onClose={() => setOffloadSack(null)}
        />
      )}
    </Dialog>
  );
}
