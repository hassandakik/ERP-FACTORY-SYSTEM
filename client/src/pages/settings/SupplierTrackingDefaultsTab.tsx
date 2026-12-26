import { useSaveAction } from "@/hooks/use-save-action";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { EmptyState, LoadingState } from "@/components/ui/page-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, MapPin, RefreshCw, Save, Truck } from "lucide-react";
import {
  toDraft,
  type TrackingDefaultSupplier,
  type TrackingDefaultsResponse,
  type DraftValue,
} from "./SupplierTrackingDefaultsTabHelpers";
import { API } from "@/lib/api/endpoints";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog } from "@/i18n/catalog/settings-preferences";
import { saveErrorToast } from "@/lib/saveErrorToast";

/** Explains what filling existing containers changes. */
function ExistingContainersHeading() {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  return (
    <CardHeader className="pb-3">
      <div className="flex items-start gap-3">
        <Truck className="mt-0.5 h-5 w-5 text-muted-foreground" />
        <div>
          <CardTitle className="text-base">{t("settings-preferences.existingContainers")}</CardTitle>
          <CardDescription>{t("settings-preferences.fillOnlyBlankShop")}</CardDescription>
        </div>
      </div>
    </CardHeader>
  );
}

export function SupplierTrackingDefaultsTab({ canManage = false }: { canManage?: boolean }) {
  const { t, tNode } = useModuleTranslation(settingsPreferencesCatalog);
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<Record<number, DraftValue>>({});
  const [savingSupplierId, setSavingSupplierId] = useState<number | null>(null);

  const { data, isLoading, isError } = useQuery<TrackingDefaultsResponse>({
    queryKey: ["/api/tracking-defaults/suppliers"],
    queryFn: async () => {
      const res = await apiRequest("GET", "/api/tracking-defaults/suppliers");
      return (await res.json()) as TrackingDefaultsResponse;
    },
  });

  useEffect(() => {
    if (!data) return;
    setDrafts((current) =>
      Object.fromEntries(data.suppliers.map((row) => [row.supplierId, current[row.supplierId] ?? toDraft(row)]))
    );
  }, [data]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data?.suppliers ?? [];
    return (data?.suppliers ?? []).filter(
      (row) => row.supplierName.toLowerCase().includes(q) || row.supplierCode.toLowerCase().includes(q)
    );
  }, [data?.suppliers, search]);

  const saveMutation = useMutation({
    mutationFn: async ({ supplierId, draft }: { supplierId: number; draft: DraftValue }) => {
      setSavingSupplierId(supplierId);
      const res = await apiRequest("PUT", `/api/tracking-defaults/suppliers/${supplierId}`, {
        locationId: null,
        shopName: draft.shopName.trim() || null,
        agentName: draft.agentName.trim() || null,
        dutyFee: draft.dutyFee.trim() || null,
      });
      return await res.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/tracking-defaults/suppliers"] });
      toast({
        title: t("settings-preferences.trackingDefaultSaved"),
        description: t("settings-preferences.newContainersWillUse"),
      });
    },
    onError: saveErrorToast(toast, { title: t("settings-preferences.couldNotSaveTracking") }),
    onSettled: () => setSavingSupplierId(null),
  });

  const backfillMutation = useSaveAction({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/tracking-defaults/backfill", {});
      return (await res.json()) as {
        containersUpdated: number;
        shopsFilled: number;
        agentsFilled: number;
        dutiesFilled: number;
      };
    },
    invalidate: [[API.containers.list.path], ["/api/git/containers"]],
    success: (result) => ({
      title: t("settings-preferences.blankTrackingFieldsBackfilled"),
      description: t("settings-preferences.containerSUpdatedShop", {
        containersUpdated: String(result.containersUpdated),
        shopsFilled: String(result.shopsFilled),
        agentsFilled: String(result.agentsFilled),
        dutiesFilled: String(result.dutiesFilled),
      }),
    }),
    errorTitle: t("settings-preferences.backfillFailed"),
  });

  const hasChanged = (row: TrackingDefaultSupplier) => {
    const draft = drafts[row.supplierId] ?? toDraft(row);
    const original = toDraft(row);
    return (
      draft.shopName.trim() !== original.shopName.trim() ||
      draft.agentName.trim() !== original.agentName.trim() ||
      draft.dutyFee.trim() !== original.dutyFee.trim()
    );
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <div>
        <div className="flex items-center gap-2">
          <MapPin className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold sm:text-xl">{t("settings-preferences.supplierTrackingDefaults")}</h2>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{t("settings-preferences.enterADefaultShop")}</p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">{t("settings-preferences.supplierMappings")}</CardTitle>
              <CardDescription>{t("settings-preferences.mappingsAreCompanySpecific")}</CardDescription>
            </div>
            <SearchField
              value={search}
              onValueChange={setSearch}
              placeholder={t("settings-preferences.searchSuppliers")}
              wrapperClassName="w-full sm:w-72"
              data-testid="input-search-supplier-tracking-defaults"
            />
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <LoadingState title={t("settings-preferences.loadingSupplierMappings")} className="py-8" />
          ) : isError ? (
            <div className="py-8 text-sm text-destructive">{t("settings-preferences.couldNotLoadSupplier")}</div>
          ) : filteredSuppliers.length === 0 ? (
            <EmptyState title={t("settings-preferences.noMatchingSuppliersFound")} className="py-8" />
          ) : (
            <div className="space-y-3">
              {filteredSuppliers.map((row) => {
                const draft = drafts[row.supplierId] ?? toDraft(row);
                const changed = hasChanged(row);
                return (
                  <div
                    key={row.supplierId}
                    className="grid gap-3 rounded-lg border p-3 md:grid-cols-2 lg:grid-cols-[minmax(160px,1.2fr)_minmax(150px,1fr)_minmax(130px,0.9fr)_minmax(125px,0.8fr)_auto] lg:items-end"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{row.supplierName}</span>
                        <Badge variant="outline" className="shrink-0 font-mono text-[11px]">
                          {row.supplierCode}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {tNode("settings-preferences.supplier", { supplierId: row.supplierId })}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">{t("settings-preferences.defaultShopName")}</Label>
                      <Input
                        value={draft.shopName}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [row.supplierId]: { ...draft, shopName: event.target.value },
                          }))
                        }
                        placeholder={t("settings-preferences.enterShopName")}
                        maxLength={255}
                        disabled={!canManage}
                        data-testid={`input-tracking-shop-${row.supplierId}`}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">{t("settings-preferences.defaultAgent")}</Label>
                      <Input
                        value={draft.agentName}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [row.supplierId]: { ...draft, agentName: event.target.value },
                          }))
                        }
                        placeholder={t("settings-preferences.eGNahli")}
                        list="tracking-agent-options"
                        disabled={!canManage}
                        data-testid={`input-tracking-agent-${row.supplierId}`}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">{t("settings-preferences.defaultDutyFee")}</Label>
                      <Input
                        value={draft.dutyFee}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [row.supplierId]: { ...draft, dutyFee: event.target.value },
                          }))
                        }
                        inputMode="decimal"
                        placeholder="e.g. 48.31"
                        disabled={!canManage}
                        data-testid={`input-tracking-duty-${row.supplierId}`}
                      />
                    </div>

                    <Button
                      size="sm"
                      onClick={() => saveMutation.mutate({ supplierId: row.supplierId, draft })}
                      disabled={!canManage || !changed || saveMutation.isPending}
                      data-testid={`button-save-tracking-default-${row.supplierId}`}
                    >
                      {savingSupplierId === row.supplierId ? (
                        <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="me-1.5 h-3.5 w-3.5" />
                      )}
                      {t("settings-preferences.save")}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          <datalist id="tracking-agent-options">
            {(data?.agentOptions ?? []).map((agent) => (
              <option key={agent} value={agent} />
            ))}
          </datalist>
        </CardContent>
      </Card>

      <Card>
        <ExistingContainersHeading />
        <CardContent>
          <Button
            variant="outline"
            onClick={() => backfillMutation.mutate()}
            disabled={!canManage || backfillMutation.isPending}
            data-testid="button-backfill-supplier-tracking-defaults"
          >
            {backfillMutation.isPending ? (
              <Loader2 className="me-2 h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="me-2 h-4 w-4" />
            )}
            {t("settings-preferences.fillBlankFieldsOn")}
          </Button>
          {!canManage && (
            <p className="mt-2 text-xs text-muted-foreground">{t("settings-preferences.adminOwnerOrDeveloper")}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
