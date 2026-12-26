// Extracted from ./AdvancedRestrictions.tsx to keep that module under the source-size cap.
import type { FactoryTabDefinition } from "@shared/factoryPermissionCatalog";
import { PageGroups } from "./RestrictionPageGroups";
import { CheckboxRow } from "./CheckboxRow";
import { Check, ChevronDown, ChevronRight, X } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ALL_FACTORY_PAGES, FACTORY_PAGE_GROUPS, FACTORY_TAB_GROUPS, FACTORY_TABS } from "./UserManagementConstants";
import { isFactoryTabVisibleInProfile } from "@shared/factoryPermissionCatalog";
import { useAdvancedRestrictionsState } from "./useAdvancedRestrictionsState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";
export { useAdvancedRestrictionsState, type AdvancedRestrictionsProps } from "./useAdvancedRestrictionsState";

/** Shows or hides every factory tab at once. */
function ShowOrHideAllTabs({
  setFactoryTabsVisible,
}: {
  setFactoryTabsVisible: (tabs: readonly FactoryTabDefinition[], visible: boolean) => void;
}) {
  const { t: mt } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="flex gap-1.5">
      <Button
        variant="outline"
        size="sm"
        onClick={() => setFactoryTabsVisible(FACTORY_TABS, true)}
        data-testid="button-factory-tabs-show-all"
      >
        <Check className="h-3 w-3 me-1" />
        {mt("settings-users.showAll")}
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setFactoryTabsVisible(FACTORY_TABS, false)}
        data-testid="button-factory-tabs-hide-all"
      >
        <X className="h-3 w-3 me-1" />
        {mt("settings-users.hideAll")}
      </Button>
    </div>
  );
}

export function AdvancedRestrictionsSection({
  hiddenCostFields,
  openTabGroups,
  setFactoryTabsVisible,
  toggleTabGroup,
}: Pick<
  ReturnType<typeof useAdvancedRestrictionsState>,
  "hiddenCostFields" | "openTabGroups" | "setFactoryTabsVisible" | "toggleTabGroup"
>) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {mt("settings-users.factoryTabs")}
        </p>
        <ShowOrHideAllTabs setFactoryTabsVisible={setFactoryTabsVisible} />
      </div>
      <p className="text-xs text-muted-foreground">
        {mtNode("settings-users.checkedTabsAreTo", { strong: <strong>{mt("settings-users.shown")}</strong> })}
      </p>
      <div className="space-y-1">
        {FACTORY_TAB_GROUPS.map((group) => {
          const groupTabs = FACTORY_TABS.filter((t) => t.group === group);
          const visibleCount = groupTabs.filter((t) => isFactoryTabVisibleInProfile(t, hiddenCostFields)).length;
          const isOpen = openTabGroups.has(group);
          return (
            <Collapsible key={group} open={isOpen} onOpenChange={() => toggleTabGroup(group)}>
              <div className="flex items-center justify-between rounded-md px-2.5 py-1.5 bg-muted/30 hover-elevate">
                <CollapsibleTrigger
                  className="flex grow items-center gap-2"
                  data-testid={`group-tabs-${group.toLowerCase().replace(/\s+/g, "-")}`}
                >
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground rtl:-scale-x-100" />
                  )}
                  <span className="text-xs font-semibold">{group}</span>
                  <Badge variant="secondary" className="text-xs">
                    {mtNode("settings-users.shown2", { visibleCount, count: groupTabs.length })}
                  </Badge>
                </CollapsibleTrigger>
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs px-2"
                    onClick={() => setFactoryTabsVisible(groupTabs, false)}
                    data-testid={`button-tabs-hide-all-${group}`}
                  >
                    {mt("settings-users.hideAll2")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs px-2"
                    onClick={() => setFactoryTabsVisible(groupTabs, true)}
                    data-testid={`button-tabs-show-all-${group}`}
                  >
                    {mt("settings-users.showAll2")}
                  </Button>
                </div>
              </div>
              <CollapsibleContent>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-1 px-2 py-1.5 ps-8">
                  {groupTabs.map((tab) => (
                    <CheckboxRow
                      key={tab.key}
                      checked={isFactoryTabVisibleInProfile(tab, hiddenCostFields)}
                      onCheckedChange={(checked) => setFactoryTabsVisible([tab], checked === true)}
                      data-testid={`checkbox-tab-${tab.key}`}
                    >
                      {tab.label}
                    </CheckboxRow>
                  ))}
                </div>
              </CollapsibleContent>
            </Collapsible>
          );
        })}
      </div>
    </div>
  );
}

export function AdvancedRestrictionsSection2({
  pageAccess,
  setPageAccess,
  toggleGroup,
  togglePage,
}: Pick<
  ReturnType<typeof useAdvancedRestrictionsState>,
  "pageAccess" | "setPageAccess" | "toggleGroup" | "togglePage"
>) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {mt("settings-users.factoryPagesHeading")}
        </p>
        <div className="flex gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPageAccess((prev) => new Set([...prev, ...ALL_FACTORY_PAGES.map((p) => p.key)]))}
            data-testid="button-factory-pages-all"
          >
            <Check className="h-3 w-3 me-1" />
            {mt("settings-users.selectAll")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setPageAccess((prev) => {
                const next = new Set(prev);
                ALL_FACTORY_PAGES.forEach((p) => next.delete(p.key));
                return next;
              })
            }
            data-testid="button-factory-pages-none"
          >
            <X className="h-3 w-3 me-1" />
            {mt("settings-users.clear")}
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {mtNode("settings-users.checkedPagesAreTo2", { strong: <strong>{mt("settings-users.available")}</strong> })}
      </p>
      <PageGroups
        pages={ALL_FACTORY_PAGES}
        groups={FACTORY_PAGE_GROUPS}
        idPrefix=""
        {...{ pageAccess, toggleGroup, togglePage }}
      />
    </div>
  );
}
