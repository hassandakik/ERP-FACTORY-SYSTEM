// Extracted from ./useNormalIntercompanyVoucher.tsx
import { intercompanyVoucherText } from "@/i18n/intercompanyVoucherTranslations";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type CashAccount = { id: number; companyId: number; type: "cash" | "bank"; name: string };

export function renderNormalIntercompanyVoucherDiv({
  copy,
  selection,
  setCounterpart,
  optionsForOtherCompany,
  reference,
  setReference,
  evidence,
  setEvidence,
  reason,
  setReason,
}: {
  copy: ReturnType<typeof intercompanyVoucherText>;
  selection: string;
  setCounterpart: React.Dispatch<React.SetStateAction<string>>;
  optionsForOtherCompany: CashAccount[];
  reference: string;
  setReference: React.Dispatch<React.SetStateAction<string>>;
  evidence: string;
  setEvidence: React.Dispatch<React.SetStateAction<string>>;
  reason: string;
  setReason: React.Dispatch<React.SetStateAction<string>>;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label htmlFor="ic-normal-counterpart">{copy.linkedCounterpart}</Label>
        <Select
          value={selection || "__none__"}
          onValueChange={(value) => setCounterpart(value === "__none__" ? "" : value)}
        >
          <SelectTrigger id="ic-normal-counterpart">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">{copy.linkedSelectCash}</SelectItem>
            {optionsForOtherCompany.map((account) => (
              <SelectItem key={`${account.type}:${account.id}`} value={`${account.type}:${account.id}`}>
                {account.name} ({account.type})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ic-normal-ref">{copy.linkedReference}</Label>
        <Input
          id="ic-normal-ref"
          value={reference}
          onChange={(event) => setReference(event.target.value)}
          placeholder={copy.linkedReference}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ic-normal-evidence">{copy.linkedEvidence}</Label>
        <Input
          id="ic-normal-evidence"
          value={evidence}
          onChange={(event) => setEvidence(event.target.value)}
          placeholder={copy.linkedEvidence}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ic-normal-reason">{copy.linkedReason}</Label>
        <Input
          id="ic-normal-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={copy.linkedReason}
        />
      </div>
    </div>
  );
}
