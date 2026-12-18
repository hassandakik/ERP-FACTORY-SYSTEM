// Extracted from ./InlineRoleEditorView.tsx
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PosLocationManager } from "./PosLocationManager";
import { PosCustomerPermissionSwitch } from "./PosCustomerPermissionSwitch";
import { useInlineRoleEditorState } from "./useInlineRoleEditorState";

export function InlineRoleEditorContent({
  canAccessCustomers,
  canSellNegativeStock,
  cashAccounts,
  daybookEditDays,
  locationCashAccounts,
  locations,
  posStation,
  posViewOnly,
  selectedLocationIds,
  setAssignedLocationId,
  setCanAccessCustomers,
  setCanSellNegativeStock,
  setDaybookEditDays,
  setLocationCashAccounts,
  setPosStation,
  setPosViewOnly,
  setSelectedLocationIds,
}: Pick<
  ReturnType<typeof useInlineRoleEditorState>,
  | "canAccessCustomers"
  | "canSellNegativeStock"
  | "cashAccounts"
  | "daybookEditDays"
  | "locationCashAccounts"
  | "locations"
  | "posStation"
  | "posViewOnly"
  | "selectedLocationIds"
  | "setAssignedLocationId"
  | "setCanAccessCustomers"
  | "setCanSellNegativeStock"
  | "setDaybookEditDays"
  | "setLocationCashAccounts"
  | "setPosStation"
  | "setPosViewOnly"
  | "setSelectedLocationIds"
>) {
  return (
    <div className="min-w-0 space-y-4 rounded-xl border border-border/60 bg-background p-3">
      <p className="text-sm font-semibold">POS Settings</p>

      <PosLocationManager
        locations={locations}
        selectedLocationIds={selectedLocationIds}
        setSelectedLocationIds={setSelectedLocationIds}
        setAssignedLocationId={setAssignedLocationId}
        locationCashAccounts={locationCashAccounts}
        setLocationCashAccounts={setLocationCashAccounts}
        posViewOnly={posViewOnly}
        cashAccounts={cashAccounts}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-sm">POS Station</Label>
          <NumericInput
            min={1}
            max={6}
            placeholder="1–6"
            value={posStation ?? ""}
            onChange={(e) => setPosStation(e.target.value ? parseInt(e.target.value) : undefined)}
            className="h-11 text-base sm:text-sm"
            data-testid="input-pos-station"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-sm">Daybook Edit Days</Label>
          <NumericInput
            min={0}
            placeholder="0 = no edit"
            value={daybookEditDays}
            onChange={(e) => setDaybookEditDays(parseInt(e.target.value) || 0)}
            className="h-11 text-base sm:text-sm"
            data-testid="input-daybook-edit-days"
          />
        </div>
      </div>

      <div className="flex min-w-0 items-start gap-3 rounded-lg border border-border/60 bg-background p-3">
        <Switch checked={posViewOnly} onCheckedChange={(v) => setPosViewOnly(v)} data-testid="switch-pos-view-only" />
        <div className="min-w-0 space-y-1">
          <Label className="text-sm cursor-pointer">Multi-Location Stock View</Label>
          <p className="text-sm text-muted-foreground">
            User can sell from their primary location and view stock at all other assigned locations. Cash account
            required for primary location only.
          </p>
        </div>
      </div>

      <PosCustomerPermissionSwitch enabled={canAccessCustomers} onChange={setCanAccessCustomers} />

      <div className="flex items-center gap-2">
        <Switch
          checked={canSellNegativeStock}
          onCheckedChange={setCanSellNegativeStock}
          data-testid="switch-can-sell-negative-stock"
        />
        <Label className="text-sm cursor-pointer">Allow 0-stock sales</Label>
      </div>
    </div>
  );
}
