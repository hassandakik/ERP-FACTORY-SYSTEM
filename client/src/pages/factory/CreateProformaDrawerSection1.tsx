// Extracted from ./CreateProformaDrawer.tsx
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { useCreateProformaDrawerModel } from "./CreateProformaDrawerModel";

export function CreateProformaDrawerSection1({ m }: { m: ReturnType<typeof useCreateProformaDrawerModel> }) {
  return (
    <div className="px-5 py-3 border-b shrink-0 flex flex-wrap gap-4 items-end">
      <div className="flex flex-col gap-1.5 min-w-[200px] flex-1">
        <Label htmlFor="proforma-customer" className="text-xs font-medium">
          Customer <span className="text-destructive">*</span>
        </Label>
        <Select
          value={m.customerId}
          onValueChange={(v) => {
            m.setCustomerId(v);
            m.setErrors((p) => {
              const n = { ...p };
              delete n.customerId;
              return n;
            });
          }}
        >
          <SelectTrigger
            id="proforma-customer"
            data-testid="select-proforma-customer"
            className={cn(m.errors.customerId && "border-destructive")}
          >
            <SelectValue placeholder="Select customer…" />
          </SelectTrigger>
          <SelectContent>
            {m.customersQuery.isLoading && (
              <SelectItem value="__loading" disabled>
                Loading…
              </SelectItem>
            )}
            {(m.customersQuery.data || []).map((c) => (
              <SelectItem key={c.id} value={String(c.id)}>
                {c.legalName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {m.errors.customerId && <p className="text-xs text-destructive">{m.errors.customerId}</p>}
      </div>

      <div className="flex flex-col gap-1.5 min-w-[200px] flex-1">
        <Label htmlFor="proforma-name" className="text-xs font-medium">
          Proforma Name <span className="text-destructive">*</span>
        </Label>
        <Input
          id="proforma-name"
          data-testid="input-proforma-name"
          value={m.proformaName}
          onChange={(e) => {
            m.setProformaName(e.target.value);
            m.setErrors((p) => {
              const n = { ...p };
              delete n.proformaName;
              return n;
            });
          }}
          placeholder="e.g. Proforma #001"
          className={cn(m.errors.proformaName && "border-destructive")}
        />
        {m.errors.proformaName && <p className="text-xs text-destructive">{m.errors.proformaName}</p>}
      </div>

      <div className="flex flex-col gap-1.5 min-w-[190px] flex-1">
        <Label htmlFor="proforma-destination" className="text-xs font-medium">
          Destination <span className="text-destructive">*</span>
        </Label>
        <Input
          id="proforma-destination"
          value={m.destination}
          onChange={(e) => m.setDestination(e.target.value)}
          placeholder="e.g. L'SHI, MALI, KINSHASA"
          list="v2-proforma-destinations"
          data-testid="input-proforma-destination-v2"
        />
        <datalist id="v2-proforma-destinations">
          <option value="L'SHI" />
          <option value="MALI" />
          <option value="KINSHASA" />
        </datalist>
        {m.errors.destination && <p className="text-xs text-destructive">{m.errors.destination}</p>}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs font-medium">Status</Label>
        <div className="flex items-center gap-2 h-9">
          <Switch checked={m.isActive} onCheckedChange={m.setIsActive} data-testid="switch-proforma-active" />
          <span className="text-sm text-muted-foreground">{m.isActive ? "Active" : "Inactive"}</span>
        </div>
      </div>

      {/* Global pricing controls */}
      <div className="flex items-center gap-2 border-l pl-4">
        <Button
          size="default"
          variant="outline"
          onClick={m.applyCatalogSellingPrice}
          data-testid="button-apply-selling-price"
        >
          Apply Sell Price
        </Button>
        <Button
          size="default"
          variant="outline"
          onClick={m.applyCatalogProductionPrice}
          data-testid="button-apply-production-price"
        >
          Apply Prod Price
        </Button>
      </div>

      {m.zeroItemCount > 0 && (
        <div className="border-l pl-4">
          <Button
            size="default"
            variant={m.showZeroItems ? "secondary" : "outline"}
            onClick={() => m.setShowZeroItems((v) => !v)}
            data-testid="button-toggle-zero-items"
          >
            {m.showZeroItems ? `Hide 0-bale (${m.zeroItemCount})` : `Show 0-bale (${m.zeroItemCount})`}
          </Button>
        </div>
      )}

      <div className="flex items-center gap-1.5 text-xs text-muted-foreground h-9 ml-auto">
        {m.draftStatus === "saved" && (
          <>
            <CheckCircle className="h-3 w-3 text-green-500" />
            Draft autosaved
          </>
        )}
      </div>
    </div>
  );
}
