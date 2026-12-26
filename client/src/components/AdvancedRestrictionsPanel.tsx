import { SearchField } from "@/components/ui/search-field";
/**
 * AdvancedRestrictionsPanel
 *
 * A self-contained, role-aware restrictions editor that reads/writes
 * the role_feature_permissions table via /api/settings/role-permissions.
 *
 * Checkbox semantics per role:
 *   Owner / Manager / POS  → checked = restriction active   (stored enabled=false)
 *   Normal User            → checked = access granted       (stored enabled=true)
 *
 * Developer / Admin rows are not editable (always full access).
 */

import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Loader2, ChevronDown, ChevronRight, Shield, Info } from "lucide-react";
import { PERMISSION_TYPE_LABELS, UNCONFIGURED_PERMISSIONS } from "@shared/permissionConfig";
import { TYPE_ORDER, type AdvancedRestrictionsPanelProps } from "./AdvancedRestrictionsPanelHelpers";
import { useAdvancedRestrictionsPanelState } from "./useAdvancedRestrictionsPanelState";
import { StopRowActivation } from "@/components/StopRowActivation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsText, settingsCatalog } from "@/i18n/catalog/settings";

export function AdvancedRestrictionsPanel({ role, companyId, companyName }: AdvancedRestrictionsPanelProps) {
  const { t, tNode } = useModuleTranslation(settingsCatalog);
  const {
    search,
    setSearch,
    openSections,
    isNormal,
    isPrivileged,
    isLoading,
    updateMutation,
    toggleKey,
    checkAllInGroup,
    toggleSection,
    hasSearch,
    filteredCatalog,
    byType,
    activeCount,
    getChecked,
    groupAllChecked,
    groupSomeChecked,
  } = useAdvancedRestrictionsPanelState({ role, companyId });

  if (isPrivileged) {
    return (
      <div className="flex items-start gap-2 rounded-md border bg-muted/20 px-3 py-2.5 text-sm text-muted-foreground">
        <Shield className="h-4 w-4 mt-0.5 shrink-0" />
        <span>{tNode("settings.accountsAlwaysFull", { role: <strong>{role}</strong> })}</span>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-4 text-muted-foreground text-sm">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t("settings.loadingRestrictions")}
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-3">
      {/* Header / helper text */}
      <div className="space-y-1">
        {isNormal ? (
          <p className="text-sm text-warning-soft-foreground bg-warning-soft border border-warning-soft-border rounded-md px-3 py-2">
            <strong>{t("settings.normalUser")}</strong> {t("settings.noAccessDefault")}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {tNode("settings.checkedItemsHidden", {
              role: <strong>{role}</strong>,
              value: companyName ? ` ${t("settings.at", { companyName })}` : "",
            })}
          </p>
        )}
        {activeCount > 0 && (
          <Badge variant="secondary" className="text-xs">
            {activeCount} {isNormal ? t("settings.granted") : t("settings.restricted")}
          </Badge>
        )}
      </div>

      {/* Search */}
      <SearchField
        value={search}
        onValueChange={setSearch}
        placeholder={t("settings.searchPermissions")}
        className="text-sm"
        aria-label={t("settings.searchPermissionsLabel")}
        data-testid="input-permission-search"
      />

      {/* Sections by type */}
      {TYPE_ORDER.map((type) => {
        if (!byType[type]) return null;
        const typeLabel = PERMISSION_TYPE_LABELS[type];
        const sectionKey = `type-${type}`;
        const isOpen = openSections.has(sectionKey) || hasSearch;
        const allGroupNames = Object.keys(byType[type]);
        const allEntriesInType = allGroupNames.flatMap((g) => byType[type][g]);
        const someChecked = allEntriesInType.some((e) => getChecked(e.key));

        return (
          <Collapsible key={type} open={isOpen} onOpenChange={() => toggleSection(sectionKey)}>
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 p-2">
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex min-h-11 min-w-0 flex-1 basis-40 items-center gap-2 rounded-md px-2 text-start hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                  data-testid={`section-${type}`}
                >
                  <RestrictionSectionChevron open={isOpen} />
                  <span className="min-w-0 break-words text-sm font-semibold">{typeLabel}</span>
                  {someChecked && (
                    <Badge variant="secondary" className="text-xs">
                      {isNormal ? t("settings.granted") : t("settings.restricted")}
                    </Badge>
                  )}
                </button>
              </CollapsibleTrigger>
              <StopRowActivation className="flex flex-wrap gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 px-3 text-sm"
                  onClick={() => checkAllInGroup(allEntriesInType, true)}
                  disabled={updateMutation.isPending}
                  data-testid={`button-check-all-${type}`}
                >
                  {isNormal ? t("settings.allowAll") : t("settings.restrictAll")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 px-3 text-sm"
                  onClick={() => checkAllInGroup(allEntriesInType, false)}
                  disabled={updateMutation.isPending}
                  data-testid={`button-uncheck-all-${type}`}
                >
                  {isNormal ? t("settings.denyAll") : t("settings.allowAll")}
                </Button>
              </StopRowActivation>
            </div>

            <CollapsibleContent>
              <div className="mt-2 min-w-0 space-y-4 ps-2">
                {allGroupNames.map((groupName) => {
                  const entries = byType[type][groupName];
                  const allChecked = groupAllChecked(entries);
                  const someGroupChecked = groupSomeChecked(entries);

                  return (
                    <div key={groupName} className="space-y-1.5">
                      {/* Group header */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <Checkbox
                            checked={allChecked}
                            aria-label={settingsText("settings.groupnamePermissions", { groupName })}
                            onCheckedChange={(v) => checkAllInGroup(entries, !!v)}
                            disabled={updateMutation.isPending}
                            data-testid={`checkbox-group-${groupName.toLowerCase().replace(/\s+/g, "-")}`}
                          />
                          <span className="text-sm font-semibold text-muted-foreground">{groupName}</span>
                          {someGroupChecked && !allChecked && (
                            <Badge variant="secondary" className="text-xs">
                              {t("settings.partial")}
                            </Badge>
                          )}
                        </div>
                      </div>

                      {/* Items */}
                      <div className="ms-3 grid min-w-0 grid-cols-1 gap-2 sm:ms-6">
                        {entries.map((entry) => {
                          const checked = getChecked(entry.key);
                          return (
                            <div
                              key={entry.key}
                              className="flex min-w-0 items-start gap-2 rounded-md border bg-card p-2.5"
                            >
                              <Checkbox
                                checked={checked}
                                aria-label={entry.label}
                                onCheckedChange={() => toggleKey(entry.key, checked)}
                                disabled={updateMutation.isPending}
                                data-testid={`checkbox-perm-${entry.key}`}
                                className="mt-0.5 shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <span className="text-sm">{entry.label}</span>
                                {entry.description && (
                                  <p className="text-xs text-muted-foreground">{entry.description}</p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CollapsibleContent>
          </Collapsible>
        );
      })}

      {/* Unconfigured section */}
      {UNCONFIGURED_PERMISSIONS.length > 0 && !hasSearch && (
        <div className="rounded-md border border-dashed px-3 py-2.5 space-y-1">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Info className="h-3.5 w-3.5" />
            <span className="font-semibold uppercase tracking-wide">{t("settings.autoDetected")}</span>
          </div>
          <p className="text-xs text-muted-foreground ms-5">{t("settings.thesePagesRoutes")}</p>
          <div className="ms-5 space-y-1 mt-2">
            {UNCONFIGURED_PERMISSIONS.map((entry) => {
              const checked = getChecked(entry.key);
              return (
                <div key={entry.key} className="flex items-center gap-2">
                  <Checkbox
                    checked={checked}
                    aria-label={entry.label}
                    onCheckedChange={() => toggleKey(entry.key, checked)}
                    disabled={updateMutation.isPending}
                    data-testid={`checkbox-perm-${entry.key}`}
                  />
                  <span className="text-sm text-muted-foreground">{entry.label}</span>
                  <Badge variant="outline" className="text-xs">
                    {t("settings.unconfigured")}
                  </Badge>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {filteredCatalog.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-3">{t("settings.noPermissionsMatch")}</p>
      )}

      {updateMutation.isPending && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          {t("settings.saving")}
        </div>
      )}
    </div>
  );
}

function RestrictionSectionChevron({ open }: { open: boolean }) {
  return open ? (
    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
  ) : (
    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground rtl:-scale-x-100" />
  );
}
