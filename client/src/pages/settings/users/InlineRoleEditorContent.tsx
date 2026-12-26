// Extracted from ./InlineRoleEditorView.tsx
import { RoleNumberField } from "./RoleNumberField";
import { SettingSwitchRow } from "../SettingSwitchRow";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PosLocationManager } from "./PosLocationManager";
import { PosCustomerPermissionSwitch } from "./PosCustomerPermissionSwitch";
import { useInlineRoleEditorState } from "./useInlineRoleEditorState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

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
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="min-w-0 space-y-4 rounded-xl border border-border/60 bg-background p-3">
      <p className="text-sm font-semibold">{t("settings-users.posSettings")}</p>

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
        <RoleNumberField
          id="role-pos-station"
          label={t("settings-users.posStation")}
          min={1}
          max={6}
          placeholder="1–6"
          value={posStation}
          onChange={setPosStation}
          data-testid="input-pos-station"
        />
        <RoleNumberField
          id="role-daybook-days"
          label={t("settings-users.daybookEditDays2")}
          min={0}
          placeholder={t("settings-users.t0NoEdit")}
          value={daybookEditDays}
          onChange={(days) => setDaybookEditDays(days || 0)}
          data-testid="input-daybook-edit-days"
        />
      </div>

      <SettingSwitchRow
        id="role-stock-view"
        label={t("settings-users.multiLocationStockView")}
        className="rounded-lg border border-border/60 bg-background p-3"
        checked={posViewOnly}
        onCheckedChange={setPosViewOnly}
        data-testid="switch-pos-view-only"
      >
        {t("settings-users.userCanSellFrom")}
      </SettingSwitchRow>

      <PosCustomerPermissionSwitch enabled={canAccessCustomers} onChange={setCanAccessCustomers} />

      <div className="flex items-center gap-2">
        <Switch
          id="role-negative-stock"
          checked={canSellNegativeStock}
          onCheckedChange={setCanSellNegativeStock}
          data-testid="switch-can-sell-negative-stock"
        />
        <Label htmlFor="role-negative-stock" className="text-sm cursor-pointer">
          {t("settings-users.allow0StockSales")}
        </Label>
      </div>
    </div>
  );
}
