import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Label } from "@/components/ui/label";
import { MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { LedgerAccount, Location } from "@shared/schema";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

interface PosLocationManagerProps {
  locations: Location[];
  selectedLocationIds: number[];
  setSelectedLocationIds: (v: number[] | ((prev: number[]) => number[])) => void;
  setAssignedLocationId: (v: number | undefined) => void;
  locationCashAccounts: Record<number, number | undefined>;
  setLocationCashAccounts: (
    v:
      | Record<number, number | undefined>
      | ((prev: Record<number, number | undefined>) => Record<number, number | undefined>)
  ) => void;
  posViewOnly: boolean;
  cashAccounts: LedgerAccount[];
}

/** How many locations are chosen. */
function AssignedLocationsLabel({ selectedLocationIds }: { selectedLocationIds: number[] }) {
  const { t, tNode } = useModuleTranslation(settingsUsersCatalog);
  return (
    <Label className="flex flex-wrap items-center gap-1.5 text-sm">
      <MapPin className="h-3 w-3" />
      {t("settings-users.assignedLocations")}
      {selectedLocationIds.length > 0 && (
        <Badge variant="secondary" className="text-xs ms-1">
          {tNode("settings-users.selected", { count: selectedLocationIds.length })}
        </Badge>
      )}
    </Label>
  );
}

export function PosLocationManager({
  locations,
  selectedLocationIds,
  setSelectedLocationIds,
  setAssignedLocationId,
  locationCashAccounts,
  setLocationCashAccounts,
  posViewOnly,
  cashAccounts,
}: PosLocationManagerProps) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const toggleLocation = (locId: number) => {
    setSelectedLocationIds((prev) => {
      const isRemoving = prev.includes(locId);
      const next = isRemoving ? prev.filter((id) => id !== locId) : [...prev, locId];
      if (next.length > 0) setAssignedLocationId(next[0]);
      if (isRemoving) {
        setLocationCashAccounts((c) => {
          const copy = { ...c };
          delete copy[locId];
          return copy;
        });
      }
      return next;
    });
  };

  const selectAllLocations = () => {
    const all = locations.map((l) => l.id);
    setSelectedLocationIds(all);
    if (all.length > 0) setAssignedLocationId(all[0]);
  };

  const clearLocations = () => {
    setSelectedLocationIds([]);
    setAssignedLocationId(undefined);
    setLocationCashAccounts({});
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AssignedLocationsLabel selectedLocationIds={selectedLocationIds} />
        <div className="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11 px-3 text-sm"
            onClick={selectAllLocations}
          >
            {t("settings-users.all")}
          </Button>
          <Button type="button" variant="ghost" size="sm" className="min-h-11 px-3 text-sm" onClick={clearLocations}>
            {t("settings-users.clear")}
          </Button>
        </div>
      </div>
      {locations.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("settings-users.noLocationsForThis")}</p>
      ) : (
        <div
          className="max-h-72 min-w-0 space-y-2 overflow-y-auto rounded-lg border p-2"
          data-testid="select-locations"
        >
          {locations.map((loc) => {
            const checked = selectedLocationIds.includes(loc.id);
            return (
              <div key={loc.id} className="space-y-1">
                <label
                  className={`flex min-h-11 min-w-0 flex-wrap items-center gap-2 rounded-md px-2 py-2 text-sm transition-colors cursor-pointer ${checked ? "bg-primary/10 text-primary font-medium" : "hover:bg-muted/50"}`}
                  data-testid={`checkbox-location-${loc.id}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleLocation(loc.id)}
                    className="rounded-sm shrink-0"
                  />
                  <span className="min-w-0 flex-1 break-words">{loc.name}</span>
                  <span className="break-words text-muted-foreground">({loc.code})</span>
                </label>
                {checked && (!posViewOnly || selectedLocationIds[0] === loc.id) && (
                  <div className="ps-6 pe-1 pb-1">
                    <UnifiedAccountPicker
                      options={cashAccounts.map((account) => ({ value: String(account.id), name: account.name }))}
                      value={locationCashAccounts[loc.id]?.toString() || ""}
                      onChange={(v) =>
                        setLocationCashAccounts((prev) => ({ ...prev, [loc.id]: v ? Number(v) : undefined }))
                      }
                      placeholder={t("settings-users.selectCashAccount")}
                      testId={`select-cash-account-loc-${loc.id}`}
                      className="h-11 text-sm"
                    />
                    {!locationCashAccounts[loc.id] && (
                      <p className="text-xs text-destructive mt-0.5">{t("settings-users.cashAccountRequired")}</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {selectedLocationIds.length === 0 && (
        <p className="text-xs text-destructive">{t("settings-users.atLeastOneLocation")}</p>
      )}
    </div>
  );
}
