import { useSaveAction } from "@/hooks/use-save-action";
import { ErrorState } from "@/components/ui/page-state";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MapPin, Layers, Plus, Trash2, Save } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog } from "@/i18n/catalog/settings-preferences";

interface Location {
  id: number;
  name: string;
  code: string;
}

interface PriceGroup {
  masterLocationId: number;
  followerLocationIds: number[];
}

// Stable empty default: if the price-group request fails, `= []` would be a new
// array every render and the sync effect would call setGroups on each one.
const NO_SAVED_GROUPS: PriceGroup[] = [];

/** Says which location sets the prices. */
function PricingFollowsText({ group, masterLoc }: { group: PriceGroup; masterLoc: Location | undefined }) {
  const { tNode, t } = useModuleTranslation(settingsPreferencesCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {tNode("settings-preferences.pricingFollows", {
        locations: (
          <strong>{t("settings-preferences.locationCount", { count: group.followerLocationIds.length })}</strong>
        ),
        master: <strong>{masterLoc?.name}</strong>,
      })}
    </p>
  );
}

export function PriceGroupsTab() {
  const { t, tNode } = useModuleTranslation(settingsPreferencesCatalog);
  const [groups, setGroups] = useState<PriceGroup[]>([]);
  const [dirty, setDirty] = useState(false);

  const { data: locations = [], isLoading: locLoading } = useQuery<Location[]>({
    queryKey: [API.locations.list.path],
  });

  const {
    data: savedGroups = NO_SAVED_GROUPS,
    isLoading: groupsLoading,
    isError: groupsFailed,
    refetch: refetchGroups,
  } = useQuery<PriceGroup[]>({
    queryKey: ["/api/location-price-groups"],
  });

  useEffect(() => {
    if (!groupsLoading && savedGroups) {
      setGroups(savedGroups);
      setDirty(false);
    }
  }, [savedGroups, groupsLoading]);

  const saveMutation = useSaveAction({
    mutationFn: async (g: PriceGroup[]) => {
      const res = await apiRequest("PUT", "/api/location-price-groups", { groups: g });
      return res.json();
    },
    invalidate: [["/api/location-price-groups"]],
    success: t("settings-preferences.priceGroupsSaved"),
    onSaved: () => {
      setDirty(false);
    },
    errorTitle: t("settings-preferences.saveFailed"),
  });

  const addGroup = () => {
    setGroups((prev) => [...prev, { masterLocationId: 0, followerLocationIds: [] }]);
    setDirty(true);
  };

  const removeGroup = (idx: number) => {
    setGroups((prev) => prev.filter((_, i) => i !== idx));
    setDirty(true);
  };

  const setMaster = (idx: number, locationId: number) => {
    setGroups((prev) =>
      prev.map((g, i) => (i === idx ? { ...g, masterLocationId: locationId, followerLocationIds: [] } : g))
    );
    setDirty(true);
  };

  const toggleFollower = (idx: number, locationId: number) => {
    setGroups((prev) =>
      prev.map((g, i) => {
        if (i !== idx) return g;
        const has = g.followerLocationIds.includes(locationId);
        return {
          ...g,
          followerLocationIds: has
            ? g.followerLocationIds.filter((id) => id !== locationId)
            : [...g.followerLocationIds, locationId],
        };
      })
    );
    setDirty(true);
  };

  const usedMasters = new Set(groups.map((g) => g.masterLocationId).filter(Boolean));

  if (locLoading || groupsLoading) {
    return <PriceGroupsLoading />;
  }

  // Saving replaces every group, so never offer the editor over groups that failed to load.
  if (groupsFailed && savedGroups === NO_SAVED_GROUPS)
    return <ErrorState onAction={() => void refetchGroups()} actionLabel={t("settings-preferences.tryAgain")} />;

  return (
    <div className="space-y-6 p-4 max-w-2xl">
      <p className="text-sm text-muted-foreground">{t("settings-preferences.configureMasterLocationsWhose")}</p>

      <div className="space-y-4">
        {groups.length === 0 && (
          <p className="text-sm text-muted-foreground py-4 text-center border rounded-md">
            {t("settings-preferences.noPriceGroupsConfigured")}
          </p>
        )}

        {groups.map((group, idx) => {
          const masterLoc = locations.find((l) => l.id === group.masterLocationId);
          const availableFollowers = locations.filter((l) => l.id !== group.masterLocationId && !usedMasters.has(l.id));
          const availableMasters = locations.filter((l) => !usedMasters.has(l.id) || l.id === group.masterLocationId);

          return (
            <div key={idx} className="border rounded-md p-4 space-y-3">
              <div className="flex items-center gap-2 justify-between flex-wrap">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <Layers className="w-4 h-4 text-muted-foreground shrink-0" />
                  <span className="text-sm font-medium">{t("settings-preferences.masterLocation")}</span>
                  <Select
                    value={group.masterLocationId ? String(group.masterLocationId) : ""}
                    onValueChange={(v) => setMaster(idx, parseInt(v))}
                  >
                    <MasterLocationTrigger idx={idx} />
                    <SelectContent>
                      {availableMasters.map((l) => (
                        <SelectItem key={l.id} value={String(l.id)}>
                          {l.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  aria-label={t("settings-preferences.remove")}
                  size="icon"
                  variant="ghost"
                  data-testid={`button-remove-group-${idx}`}
                  onClick={() => removeGroup(idx)}
                >
                  <Trash2 className="w-4 h-4 text-destructive" />
                </Button>
              </div>

              {group.masterLocationId > 0 && (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    {tNode("settings-preferences.selectLocationsThatWill", {
                      name: <strong>{masterLoc?.name}</strong>,
                    })}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {availableFollowers.length === 0 && (
                      <span className="text-xs text-muted-foreground italic">
                        {t("settings-preferences.noOtherLocationsAvailable")}
                      </span>
                    )}
                    {availableFollowers.map((l) => {
                      const selected = group.followerLocationIds.includes(l.id);
                      return (
                        <button
                          key={l.id}
                          aria-pressed={selected}
                          data-testid={`toggle-follower-${idx}-${l.id}`}
                          onClick={() => toggleFollower(idx, l.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border transition-colors hover-elevate"
                          style={{
                            background: selected ? "hsl(var(--primary))" : undefined,
                            color: selected ? "hsl(var(--primary-foreground))" : undefined,
                          }}
                        >
                          <MapPin className="w-3 h-3" />
                          {l.name}
                        </button>
                      );
                    })}
                  </div>
                  {group.followerLocationIds.length > 0 && <PricingFollowsText group={group} masterLoc={masterLoc} />}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <AddGroupButton addGroup={addGroup} locations={locations} />

        {dirty && (
          <Button
            size="sm"
            data-testid="button-save-price-groups"
            onClick={() => saveMutation.mutate(groups)}
            disabled={saveMutation.isPending}
          >
            <Save className="w-3.5 h-3.5 me-1.5" />
            {saveMutation.isPending ? t("settings-preferences.saving2") : t("settings-preferences.saveChanges2")}
          </Button>
        )}
      </div>
    </div>
  );
}

function PriceGroupsLoading() {
  return (
    <div className="space-y-3 p-4">
      {[1, 2].map((i) => (
        <Skeleton key={i} className="h-24 w-full" />
      ))}
    </div>
  );
}

function AddGroupButton({ addGroup, locations }: { addGroup: () => void; locations: Location[] }) {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  return (
    <Button
      variant="outline"
      size="sm"
      data-testid="button-add-price-group"
      onClick={addGroup}
      disabled={locations.length === 0}
    >
      <Plus className="w-3.5 h-3.5 me-1.5" />
      {t("settings-preferences.addGroup")}
    </Button>
  );
}

function MasterLocationTrigger({ idx }: { idx: number }) {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  return (
    <SelectTrigger
      aria-label={t("settings-preferences.masterLocation")}
      data-testid={`select-master-location-${idx}`}
      className="w-48"
    >
      <SelectValue placeholder={t("settings-preferences.selectMaster")} />
    </SelectTrigger>
  );
}
