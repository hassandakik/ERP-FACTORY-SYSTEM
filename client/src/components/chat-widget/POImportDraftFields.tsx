// Extracted from ./POImportDraftCard.tsx
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { POImportDraft } from "./chatWidgetTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";

export function POImportDraftFields({
  poNumber,
  setPoNumber,
  containerNumber,
  setContainerNumber,
  importDate,
  setImportDate,
  requiresCurrencyConfirmation,
  currencyConfirmed,
  currency,
  setCurrency,
  setCurrencyConfirmed,
  draft,
  supplierId,
  setSupplierId,
}: {
  poNumber: string;
  setPoNumber: Dispatch<SetStateAction<string>>;
  containerNumber: string;
  setContainerNumber: Dispatch<SetStateAction<string>>;
  importDate: string;
  setImportDate: Dispatch<SetStateAction<string>>;
  requiresCurrencyConfirmation: boolean;
  currencyConfirmed: boolean;
  currency: string;
  setCurrency: Dispatch<SetStateAction<string>>;
  setCurrencyConfirmed: Dispatch<SetStateAction<boolean>>;
  draft: POImportDraft;
  supplierId: number | null;
  setSupplierId: Dispatch<SetStateAction<number | null>>;
}) {
  return (
    <div className="px-3 pt-2 pb-1 grid grid-cols-1 min-[480px]:grid-cols-2 gap-x-3 gap-y-1.5">
      <label className="block">
        <span className="block text-[11px] text-muted-foreground mb-0.5">PO Number</span>
        <Input
          value={poNumber}
          onChange={(e) => setPoNumber(e.target.value)}
          className="h-7 text-xs"
          placeholder="PO-2024-001"
          data-testid="input-po-number"
        />
      </label>
      <label className="block">
        <span className="block text-[11px] text-muted-foreground mb-0.5">Container</span>
        <Input
          value={containerNumber}
          onChange={(e) => setContainerNumber(e.target.value)}
          className="h-7 text-xs"
          placeholder="CONT-001"
          data-testid="input-container-number"
        />
      </label>
      <label className="block">
        <span className="block text-[11px] text-muted-foreground mb-0.5">Import Date</span>
        <Input
          type="date"
          value={importDate}
          onChange={(e) => setImportDate(e.target.value)}
          className="h-7 text-xs"
          data-testid="input-import-date"
        />
      </label>
      {requiresCurrencyConfirmation && (
        <div>
          <p className="text-[11px] text-muted-foreground mb-0.5">
            Invoice Currency {!currencyConfirmed && <span className="text-warning-soft-foreground">(confirm)</span>}
          </p>
          <Select
            value={currencyConfirmed ? currency : ""}
            onValueChange={(v) => {
              setCurrency(v === "ZMW" ? "ZMW" : "USD");
              setCurrencyConfirmed(true);
            }}
          >
            <SelectTrigger className="h-7 text-xs" aria-label="Invoice Currency" data-testid="select-po-draft-currency">
              <SelectValue placeholder={`Sheet says ${draft.currency}; confirm USD or ZMW`} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="USD">USD — dollars</SelectItem>
              <SelectItem value="ZMW">ZMW — Kwacha (K)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}
      <div>
        <p className="text-[11px] text-muted-foreground mb-0.5">
          Supplier {draft.unresolvedSupplier && <span className="text-warning-soft-foreground">(not matched)</span>}
        </p>
        <Select value={supplierId ? String(supplierId) : ""} onValueChange={(v) => setSupplierId(Number(v))}>
          <SelectTrigger className="h-7 text-xs" aria-label="Supplier" data-testid="select-supplier">
            <SelectValue placeholder={draft.supplierRaw || "Pick supplier"} />
          </SelectTrigger>
          <SelectContent>
            {draft.allSuppliers.map((s) => (
              <SelectItem key={s.id} value={String(s.id)}>
                {s.name} {s.code ? `(${s.code})` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
