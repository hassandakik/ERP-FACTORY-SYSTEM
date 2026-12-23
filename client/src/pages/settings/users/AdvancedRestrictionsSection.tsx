// Extracted from ./AdvancedRestrictions.tsx to keep that module under the source-size cap.
import { CheckboxRow } from "./CheckboxRow";
import { Check, ChevronDown, ChevronRight, X } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ALL_FACTORY_PAGES, FACTORY_PAGE_GROUPS, FACTORY_TAB_GROUPS, FACTORY_TABS } from "./UserManagementConstants";
import { isFactoryTabVisibleInProfile } from "@shared/factoryPermissionCatalog";
import { useAdvancedRestrictionsState } from "./useAdvancedRestrictionsState";
export { useAdvancedRestrictionsState, type AdvancedRestrictionsProps } from "./useAdvancedRestrictionsState";

export function AdvancedRestrictionsSection({
  hiddenCostFields,
  openTabGroups,
  setFactoryTabsVisible,
  toggleTabGroup,
}: Pick<
  ReturnType<typeof useAdvancedRestrictionsState>,
  "hiddenCostFields" | "openTabGroups" | "setFactoryTabsVisible" | "toggleTabGroup"
>) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Factory Tabs</p>
        <div className="flex gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setFactoryTabsVisible(FACTORY_TABS, true)}
            data-testid="button-factory-tabs-show-all"
          >
            <Check className="h-3 w-3 me-1" />
            Show All
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setFactoryTabsVisible(FACTORY_TABS, false)}
            data-testid="button-factory-tabs-hide-all"
          >
            <X className="h-3 w-3 me-1" />
            Hide All
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Checked tabs are <strong>shown</strong> to this user. Uncheck a tab to hide it. Customer Loading is off by
        default and must be checked to grant access.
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
                    {visibleCount}/{groupTabs.length} shown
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
                    Hide all
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-xs px-2"
                    onClick={() => setFactoryTabsVisible(groupTabs, true)}
                    data-testid={`button-tabs-show-all-${group}`}
                  >
                    Show all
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
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Factory Pages</p>
        <div className="flex gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPageAccess((prev) => new Set([...prev, ...ALL_FACTORY_PAGES.map((p) => p.key)]))}
            data-testid="button-factory-pages-all"
          >
            <Check className="h-3 w-3 me-1" />
            Select all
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
            Clear
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Checked pages are <strong>available</strong> to this user. If any Factory page is checked, only the checked
        Factory pages are available. Clear all Factory page checks for unrestricted Factory page access.
      </p>
      <div className="space-y-3 border rounded-md p-3 max-h-48 overflow-y-auto">
        {FACTORY_PAGE_GROUPS.map((group) => {
          const groupPages = ALL_FACTORY_PAGES.filter((p) => p.group === group);
          const allSel = groupPages.every((p) => pageAccess.has(p.key));
          const someSel = groupPages.some((p) => pageAccess.has(p.key));
          return (
            <div key={group} className="space-y-1.5">
              <div className="flex items-center gap-2">
                <CheckboxRow
                  heading
                  checked={allSel}
                  onCheckedChange={() => toggleGroup(group, groupPages)}
                  data-testid={`checkbox-group-${group.toLowerCase().replace(/\s+/g, "-")}`}
                >
                  {group}
                </CheckboxRow>
                {someSel && !allSel && (
                  <Badge variant="secondary" className="text-xs">
                    partial
                  </Badge>
                )}
              </div>
              <div className="ms-6 grid grid-cols-1 md:grid-cols-2 gap-1">
                {groupPages.map((page) => (
                  <CheckboxRow
                    key={page.key}
                    checked={pageAccess.has(page.key)}
                    onCheckedChange={() => togglePage(page.key)}
                    data-testid={`checkbox-page-${page.key.replace(/\//g, "-")}`}
                  >
                    {page.label}
                  </CheckboxRow>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
