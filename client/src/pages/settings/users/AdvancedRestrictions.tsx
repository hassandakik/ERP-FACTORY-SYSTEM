import { CheckboxRow } from "./CheckboxRow";
import { Shield, ChevronDown, ChevronRight, User } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { FACTORY_COST_FIELDS, ERP_COST_FIELDS } from "./UserManagementConstants";
import { FACTORY_EMPTY_CONTAINER_GRANT_KEY } from "@shared/factoryPermissionCatalog";
import {
  AdvancedRestrictionsSection,
  AdvancedRestrictionsSection2,
  useAdvancedRestrictionsState,
  type AdvancedRestrictionsProps,
} from "./AdvancedRestrictionsSection";
import { AdvancedRestrictionsContent } from "./AdvancedRestrictionsContent";
import { PressingOperatorPresetCard } from "./PressingOperatorPresetCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

export function AdvancedRestrictions(props: AdvancedRestrictionsProps) {
  const { t, tNode } = useModuleTranslation(settingsUsersCatalog);
  const {
    advancedOpen,
    emptyContainerGranted,
    hiddenCostFields,
    hiddenErpCostFields,
    hiddenFieldCount,
    hiddenTabCount,
    isPrivileged,
    isViewOnly,
    openTabGroups,
    pageAccess,
    relevantPageCount,
    restrictionCount,
    setAdvancedOpen,
    setFactoryTabsVisible,
    setHiddenCostFields,
    setPageAccess,
    toggleCostField,
    toggleErpCostField,
    toggleGroup,
    togglePage,
    toggleTabGroup,
  } = useAdvancedRestrictionsState(props);

  const { user, hasErpAccess, hasFactoryAccess, setHasErpAccess, setHasFactoryAccess } = props;

  return (
    <Card>
      <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
        <CardHeader className="pb-3">
          <CollapsibleTrigger className="w-full space-y-1 text-start" data-testid="button-toggle-advanced-restrictions">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Shield className="h-4 w-4" />
                {t("settings-users.advancedRestrictions")}
                {restrictionCount > 0 && (
                  <Badge variant="secondary" className="text-xs font-normal ms-1">
                    {tNode("settings-users.active", { restrictionCount })}
                  </Badge>
                )}
              </CardTitle>
              <div className="text-muted-foreground">
                {advancedOpen ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                )}
              </div>
            </div>
            {!advancedOpen && (
              <RestrictionSummary
                relevantPageCount={relevantPageCount}
                hiddenTabCount={hiddenTabCount}
                hiddenFieldCount={hiddenFieldCount}
                isPrivileged={isPrivileged}
                hiddenErpCostFields={hiddenErpCostFields}
                emptyContainerGranted={emptyContainerGranted}
              />
            )}
          </CollapsibleTrigger>
        </CardHeader>
        <CollapsibleContent>
          <CardContent className="space-y-5 pt-0">
            {isPrivileged ? (
              <p className="text-sm text-muted-foreground">{t("settings-users.adminOwnerDeveloperAccounts")}</p>
            ) : (
              <>
                <div className="flex items-start gap-2 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30 px-3 py-2 text-xs text-blue-700 dark:text-blue-300">
                  <User className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                  <span>
                    {tNode("settings-users.theseRestrictionsApplyTo", { username: <strong>{user.username}</strong> })}
                  </span>
                </div>
                {hasFactoryAccess && !isViewOnly && (
                  <div className="space-y-2 rounded-md border p-3" data-testid="section-container-loading-actions">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {t("settings-users.containerLoadingActions")}
                    </p>
                    <label className="flex cursor-pointer items-start gap-3">
                      <Checkbox
                        checked={emptyContainerGranted}
                        onCheckedChange={(checked) =>
                          setHiddenCostFields((prev) =>
                            checked === true
                              ? Array.from(new Set([...prev, FACTORY_EMPTY_CONTAINER_GRANT_KEY]))
                              : prev.filter((key) => key !== FACTORY_EMPTY_CONTAINER_GRANT_KEY)
                          )
                        }
                        data-testid="checkbox-allow-empty-container"
                      />
                      <span className="space-y-1">
                        <span className="block text-sm font-medium">{t("settings-users.allowEmptyContainer")}</span>
                        <span className="block text-xs text-muted-foreground">
                          {t("settings-users.allowThisUserTo")}
                        </span>
                      </span>
                    </label>
                  </div>
                )}
                <PressingOperatorPresetCard
                  setHasErpAccess={setHasErpAccess}
                  setHasFactoryAccess={setHasFactoryAccess}
                  setPageAccess={setPageAccess}
                  setHiddenCostFields={setHiddenCostFields}
                />
                {hasFactoryAccess && (
                  <AdvancedRestrictionsSection2
                    pageAccess={pageAccess}
                    setPageAccess={setPageAccess}
                    toggleGroup={toggleGroup}
                    togglePage={togglePage}
                  />
                )}

                {hasErpAccess && isViewOnly && (
                  <div
                    className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground"
                    data-testid="view-only-all-erp-pages"
                  >
                    {t("settings-users.viewOnlyCanBrowse")}
                  </div>
                )}

                {hasErpAccess && !isViewOnly && (
                  <AdvancedRestrictionsContent
                    pageAccess={pageAccess}
                    setPageAccess={setPageAccess}
                    toggleGroup={toggleGroup}
                    togglePage={togglePage}
                  />
                )}

                {hasFactoryAccess && (
                  <AdvancedRestrictionsSection
                    hiddenCostFields={hiddenCostFields}
                    openTabGroups={openTabGroups}
                    setFactoryTabsVisible={setFactoryTabsVisible}
                    toggleTabGroup={toggleTabGroup}
                  />
                )}

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t("settings-users.factoryFinancialCostFields")}
                  </p>
                  <p className="text-xs text-muted-foreground">{t("settings-users.checkedFieldsAndFinancial")}</p>
                  <div className="space-y-1.5 border rounded-md p-3">
                    {FACTORY_COST_FIELDS.map((field) => (
                      <CheckboxRow
                        key={field.key}
                        checked={hiddenCostFields.includes(field.key)}
                        onCheckedChange={() => toggleCostField(field.key)}
                        data-testid={`checkbox-cost-${field.key}`}
                      >
                        {field.label}
                      </CheckboxRow>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t("settings-users.exportPrintVisibility")}
                  </p>
                  <p className="text-xs text-muted-foreground">{t("settings-users.checkedItemsWillBe")}</p>
                  <div className="space-y-1.5 border rounded-md p-3">
                    <CheckboxRow
                      checked={hiddenCostFields.includes("hide_export_selling_price")}
                      onCheckedChange={() => toggleCostField("hide_export_selling_price")}
                      data-testid="checkbox-cost-hide_export_selling_price"
                    >
                      {t("settings-users.hideSellingPricesIn")}
                    </CheckboxRow>
                    <CheckboxRow
                      checked={hiddenCostFields.includes("hide_export_cost_price")}
                      onCheckedChange={() => toggleCostField("hide_export_cost_price")}
                      data-testid="checkbox-cost-hide_export_cost_price"
                    >
                      {t("settings-users.hideCostProductionPrices")}
                    </CheckboxRow>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t("settings-users.daybookRestrictions")}
                  </p>
                  <div className="border rounded-md p-3">
                    <CheckboxRow
                      checked={hiddenCostFields.includes("daybook_own_only")}
                      onCheckedChange={() => toggleCostField("daybook_own_only")}
                      data-testid="checkbox-daybook-own-only"
                    >
                      {t("settings-users.showOnlyEntriesThey")}
                    </CheckboxRow>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t("settings-users.erpCostProfitFields")}
                  </p>
                  <p className="text-xs text-muted-foreground">{t("settings-users.checkedItemsWillBe2")}</p>
                  <div className="space-y-1.5 border rounded-md p-3">
                    {ERP_COST_FIELDS.map((field) => (
                      <CheckboxRow
                        key={field.key}
                        checked={hiddenErpCostFields.includes(field.key)}
                        onCheckedChange={() => toggleErpCostField(field.key)}
                        data-testid={`checkbox-erp-cost-${field.key}`}
                      >
                        {field.label}
                      </CheckboxRow>
                    ))}
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

function RestrictionSummary({
  relevantPageCount,
  hiddenTabCount,
  hiddenFieldCount,
  isPrivileged,
  hiddenErpCostFields,
  emptyContainerGranted,
}: Pick<
  ReturnType<typeof useAdvancedRestrictionsState>,
  | "relevantPageCount"
  | "hiddenTabCount"
  | "hiddenFieldCount"
  | "isPrivileged"
  | "hiddenErpCostFields"
  | "emptyContainerGranted"
>) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const pageCount = relevantPageCount;
  const tabCount = hiddenTabCount;
  const fieldCount = hiddenFieldCount;
  const erpCount = isPrivileged ? 0 : hiddenErpCostFields.length;
  const parts: string[] = [];
  if (pageCount > 0) parts.push(t("settings-users.pagesAllowed", { count: pageCount }));
  if (tabCount > 0) parts.push(t("settings-users.tabsHidden", { count: tabCount }));
  if (fieldCount > 0) parts.push(t("settings-users.factoryFieldsHidden", { count: fieldCount }));
  if (erpCount > 0) parts.push(t("settings-users.erpFieldsHidden", { count: erpCount }));
  if (emptyContainerGranted) parts.push(t("settings-users.emptyContainerAllowed"));
  return (
    <p className="text-xs text-muted-foreground font-normal mt-1">
      {parts.length > 0 ? parts.join(" · ") : t("settings-users.noAdditionalRestrictionsActive")}
    </p>
  );
}
