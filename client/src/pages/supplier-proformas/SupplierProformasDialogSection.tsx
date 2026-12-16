import { FormDialog } from "@/components/form-dialog/FormDialog";
import { useForm } from "react-hook-form";
// Extracted from ./SupplierProformasSection.tsx
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSupplierProformasState } from "./useSupplierProformasState";

type CreateProps = Pick<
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
>;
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
}: CreateProps) {
  const destinationCompanyId = Number(createDestinationId || ownerCompanyId);
  const dialog = useForm({
    values: { reference: createRef, notes: createNotes, destinationCompanyId },
    mode: "onChange",
  });
  const blocked = !createRef.trim() || !destinationCompanyId;
  return (
    <FormDialog
      open={showCreateDialog}
      onOpenChange={setShowCreateDialog}
      form={dialog}
      title="Create Proforma"
      contentClassName="max-w-md"
      submitLabel="Create"
      submitTestId="button-confirm-create"
      pending={createMutation.isPending}
      submitDisabled={blocked}
      otherErrors="caller"
      onSubmit={(values) => {
        if (!blocked) return createMutation.mutateAsync(values);
      }}
    >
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
      </div>
    </FormDialog>
  );
}
