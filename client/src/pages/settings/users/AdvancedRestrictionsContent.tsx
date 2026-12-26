// Extracted from ./AdvancedRestrictions.tsx
import { PageGroups } from "./RestrictionPageGroups";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ALL_ERP_PAGES, ERP_PAGE_GROUPS } from "./UserManagementConstants";
import { useAdvancedRestrictionsState } from "./AdvancedRestrictionsSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

export function AdvancedRestrictionsContent({
  pageAccess,
  setPageAccess,
  toggleGroup,
  togglePage,
}: Pick<
  ReturnType<typeof useAdvancedRestrictionsState>,
  "pageAccess" | "setPageAccess" | "toggleGroup" | "togglePage"
>) {
  const { t, tNode } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("settings-users.erpPagesHeading")}
        </p>
        <div className="flex gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPageAccess((prev) => new Set([...prev, ...ALL_ERP_PAGES.map((p) => p.key)]))}
            data-testid="button-erp-pages-all"
          >
            <Check className="h-3 w-3 me-1" />
            {t("settings-users.all")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setPageAccess((prev) => {
                const next = new Set(prev);
                ALL_ERP_PAGES.forEach((p) => next.delete(p.key));
                return next;
              })
            }
            data-testid="button-erp-pages-none"
          >
            <X className="h-3 w-3 me-1" />
            {t("settings-users.none")}
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {tNode("settings-users.checkedPagesAreTo", { strong: <strong>{t("settings-users.available")}</strong> })}
      </p>
      <PageGroups
        pages={ALL_ERP_PAGES}
        groups={ERP_PAGE_GROUPS}
        idPrefix="erp-"
        {...{ pageAccess, toggleGroup, togglePage }}
      />
    </div>
  );
}
