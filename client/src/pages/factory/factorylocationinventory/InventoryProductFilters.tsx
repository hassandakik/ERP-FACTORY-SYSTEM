// Extracted from ./FactoryLocationInventoryProductView.tsx
import { FileText, Zap } from "lucide-react";
import { type FactoryLocationInventoryModel } from "./BreakdownStatCard";

export function InventoryProductFilters({ inventory }: { inventory: FactoryLocationInventoryModel }) {
  return (
    <div className="w-full flex items-center gap-2 mb-1 p-2 rounded-md bg-primary/10 border border-primary/20">
      <FileText className="h-4 w-4 text-primary shrink-0" />
      <span className="text-sm font-medium text-primary">
        Editing proforma: <span className="font-bold">{inventory.proformaName}</span>
      </span>
      <span className="text-xs text-muted-foreground ms-1 flex-1">
        {inventory.proformaAutoSave
          ? "— Changes auto-save 2 s after you stop editing"
          : "— Select items and click Update Proforma to save changes"}
      </span>
      <button
        onClick={inventory.toggleProformaAutoSave}
        className={`flex items-center gap-1.5 px-2.5 h-7 rounded border text-xs font-medium transition-colors shrink-0 ${
          inventory.proformaAutoSave
            ? "bg-success-soft border-success-soft-border text-success-soft-foreground"
            : "bg-background border-border text-muted-foreground"
        }`}
        data-testid="button-proforma-autosave-toggle"
      >
        <Zap
          className={`h-3.5 w-3.5 ${inventory.proformaAutoSave ? "fill-green-500 text-success-soft-foreground" : ""}`}
        />
        Autosave
        <span
          className={`w-7 h-3.5 rounded-full relative transition-colors ${inventory.proformaAutoSave ? "bg-green-500" : "bg-muted-foreground/30"}`}
        >
          <span
            className={`absolute top-0.5 w-2.5 h-2.5 rounded-full bg-white shadow-sm transition-transform ${inventory.proformaAutoSave ? "translate-x-3.5" : "translate-x-0.5"}`}
          />
        </span>
      </button>
    </div>
  );
}
