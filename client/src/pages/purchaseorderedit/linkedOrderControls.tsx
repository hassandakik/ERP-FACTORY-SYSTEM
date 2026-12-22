import { Button } from "@/components/ui/button";
import { Loader2, Save } from "lucide-react";
import type { usePurchaseOrderEditState } from "./usePurchaseOrderEditState";
type Model = ReturnType<typeof usePurchaseOrderEditState>;
export function FreightCreditor({ model }: { model: Model }) {
  const linked = model.po?.linkedEdit;
  const historical = linked?.originKind === "historical-po";
  return (
    <>
      {" "}
      {historical && linked?.editable && linked.freightContext?.freightEditable && (
        <div className="space-y-2 rounded border p-3 text-sm">
          <label className="block font-medium" htmlFor="linked-freight-creditor">
            Effective freight creditor
          </label>
          <select
            id="linked-freight-creditor"
            className="w-full rounded border bg-background p-2"
            value={model.freightCreditorSelection}
            onChange={(e) => {
              model.setFreightCreditorSelection(e.target.value);
              model.setFreightCreditorConfirmed(false);
            }}
          >
            <option value="">
              Keep current —{" "}
              {linked.freightContext.payer === "supplier" ? "Supplier" : linked.freightContext.accountName}
            </option>
            <option value="supplier">External supplier</option>
            {(linked.freightContext.creditorChoices ?? []).map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.code} — {a.name}
              </option>
            ))}
          </select>
          <p className="text-muted-foreground">
            A change reallocates only the reviewed unpaid freight liability in Properties. It does not reverse cash or
            change the destination supplier.
          </p>
          {model.freightCreditorSelection !== "" && (
            <label className="flex gap-2 items-start">
              <input
                type="checkbox"
                checked={model.freightCreditorConfirmed}
                onChange={(e) => model.setFreightCreditorConfirmed(e.target.checked)}
              />
              I confirm the original freight amount is still fully unpaid and the document supports this creditor
              correction.
            </label>
          )}
        </div>
      )}
    </>
  );
}
function cannotSave(model: Model) {
  const linked = model.po?.linkedEdit;
  const historical = linked?.originKind === "historical-po";
  return (
    model.updateMutation.isPending ||
    (!!linked &&
      (!linked.editable ||
        (historical && model.adjustmentReason.trim().length < 8) ||
        (historical && (!model.adjustmentConfirmed || model.adjustmentReference.trim().length < 5))))
  );
}
export function OrderActions({ model }: { model: Model }) {
  const linked = model.po?.linkedEdit;
  return (
    <div className="flex gap-2">
      <Button variant="outline" onClick={() => model.navigate("/daybook")} data-testid="button-cancel">
        Cancel
      </Button>
      <Button onClick={model.handleSave} disabled={cannotSave(model)} data-testid="button-save">
        {model.updateMutation.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin me-2" />
        ) : (
          <Save className="h-4 w-4 me-2" />
        )}
        {linked && linked.originKind !== "historical-po" ? "Confirm linked PO changes" : "Save"}
      </Button>
    </div>
  );
}
