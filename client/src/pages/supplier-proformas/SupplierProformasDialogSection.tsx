// Extracted from ./SupplierProformasSection.tsx
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSupplierProformasState } from "./useSupplierProformasState";

export function SupplierProformasDialogSection({
  createDestinationId,
  createMutation,
  createNotes,
  createRef,
  destinations,
  ownerCompanyId,
  setCreateDestinationId,
  setCreateNotes,
  setCreateRef,
  setShowCreateDialog,
  showCreateDialog,
}: Pick<
  ReturnType<typeof useSupplierProformasState>,
  | "createDestinationId"
  | "createMutation"
  | "createNotes"
  | "createRef"
  | "destinations"
  | "ownerCompanyId"
  | "setCreateDestinationId"
  | "setCreateNotes"
  | "setCreateRef"
  | "setShowCreateDialog"
  | "showCreateDialog"
>) {
  return (
    <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Create Proforma</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-1 block">Reference *</label>
            <Input
              value={createRef}
              onChange={(e) => setCreateRef(e.target.value)}
              placeholder="e.g. PF-2026-001"
              data-testid="input-proforma-ref"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">Notes</label>
            <Textarea
              value={createNotes}
              onChange={(e) => setCreateNotes(e.target.value)}
              placeholder="Optional notes..."
              data-testid="input-proforma-notes"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">Destination company *</label>
            <Select value={createDestinationId || String(ownerCompanyId ?? "")} onValueChange={setCreateDestinationId}>
              <SelectTrigger data-testid="select-proforma-destination">
                <SelectValue placeholder="Select destination" />
              </SelectTrigger>
              <SelectContent>
                {destinations.map((company) => (
                  <SelectItem key={company.id} value={String(company.id)}>
                    {company.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button variant="outline" onClick={() => setShowCreateDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={() =>
                createMutation.mutate({
                  reference: createRef,
                  notes: createNotes,
                  destinationCompanyId: Number(createDestinationId || ownerCompanyId),
                })
              }
              disabled={!createRef.trim() || !Number(createDestinationId || ownerCompanyId) || createMutation.isPending}
              data-testid="button-confirm-create"
            >
              Create
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
