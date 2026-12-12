// Extracted from ./PostOffloadDialog.tsx
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { ApiListRow } from "@shared/apiTypes";

const DATE_INPUT = { type: "date", "aria-label": "Date", className: "w-48" } as const;

export function PostOffloadEditChargeFields({
  editDesc,
  setEditDesc,
  editAmount,
  setEditAmount,
  editCcy,
  setEditCcy,
  ledgerAccounts,
  editLedgerId,
  setEditLedgerId,
  editTxDate,
  setEditTxDate,
}: {
  editDesc: string;
  setEditDesc: Dispatch<SetStateAction<string>>;
  editAmount: string;
  setEditAmount: Dispatch<SetStateAction<string>>;
  editCcy: string;
  setEditCcy: Dispatch<SetStateAction<string>>;
  ledgerAccounts: ApiListRow[];
  editLedgerId: string;
  setEditLedgerId: Dispatch<SetStateAction<string>>;
  editTxDate: string;
  setEditTxDate: Dispatch<SetStateAction<string>>;
}) {
  return (
    <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
      <div className="col-span-2 space-y-1">
        <label className="text-sm font-medium">Description</label>
        <Input value={editDesc} onChange={(e) => setEditDesc(e.target.value)} placeholder="e.g. Port duty" />
      </div>
      <div className="space-y-1">
        <label className="text-sm font-medium">Amount</label>
        <NumericInput
          value={editAmount}
          onChange={(e) => setEditAmount(e.target.value)}
          step="0.01"
          placeholder="0.00"
        />
      </div>
      <div className="space-y-1">
        <label className="text-sm font-medium">Currency</label>
        <Select value={editCcy} onValueChange={setEditCcy}>
          <SelectTrigger aria-label="Currency">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {["USD", "EUR", "GBP", "AUD", "LBP"].map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="col-span-2 space-y-1">
        <label className="text-sm font-medium">Account (optional)</label>
        <UnifiedAccountPicker
          options={[
            { value: "__none__", name: "None" },
            ...ledgerAccounts
              .filter((a) => a.isPostingLeaf !== false)
              .map((a) => ({ value: String(a.id), name: String(a.name ?? "") })),
          ]}
          value={editLedgerId || "__none__"}
          selectedFallbackName={ledgerAccounts.find((a) => String(a.id) === editLedgerId)?.name?.toString()}
          onChange={(v) => setEditLedgerId(v === "__none__" ? "" : v)}
          placeholder={"Select account (optional)"}
        />
      </div>
      <div className="col-span-2 space-y-1">
        <label className="text-sm font-medium">Date</label>
        <Input {...DATE_INPUT} value={editTxDate} onChange={(e) => setEditTxDate(e.target.value)} />
      </div>
    </div>
  );
}
