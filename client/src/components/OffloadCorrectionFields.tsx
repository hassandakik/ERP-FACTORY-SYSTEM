import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { useOffloadDialogModel } from "./OffloadDialogModel";

export function OffloadCorrectionFields({ m }: { m: ReturnType<typeof useOffloadDialogModel> }) {
  return (
    <div className="space-y-3 rounded border p-3 text-sm">
      <Label>Correction action</Label>
      <label className="flex gap-2">
        <input
          type="radio"
          name="linked-correction"
          checked={m.correctionAction === "replace"}
          onChange={() => m.setCorrectionAction("replace")}
        />
        Edit and replace offload
      </label>
      <label className="flex gap-2">
        <input
          type="radio"
          name="linked-correction"
          checked={m.correctionAction === "reverse"}
          onChange={() => m.setCorrectionAction("reverse")}
        />
        Reverse offload and return to OTW
      </label>
      <label>
        Correction reason
        <Input
          value={m.correctionReason}
          onChange={(e) => m.setCorrectionReason(e.target.value)}
          maxLength={1000}
        />
      </label>
      <label>
        Local charge correction evidence
        <Input
          value={m.localChargeEvidence}
          onChange={(e) => m.setLocalChargeEvidence(e.target.value)}
          placeholder="Actual refund, reclassification or no local charges"
          maxLength={2000}
        />
      </label>
      <label className="flex gap-2 items-start">
        <input
          type="checkbox"
          checked={m.confirmedLocalChargeCorrection}
          onChange={(e) => m.setConfirmedLocalChargeCorrection(e.target.checked)}
        />
        I confirm the actual local charge correction (or no local charges); do not reverse any supplier or
        linked payment.
      </label>
    </div>
  );
}
