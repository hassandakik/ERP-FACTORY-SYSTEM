import { Badge } from "@/components/ui/badge";
import { CheckboxRow } from "./CheckboxRow";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

interface Page {
  key: string;
  label: string;
  group: string;
}

/** Page checkboxes under a checkbox for their whole group; used for ERP and Factory pages. */
export function PageGroups({
  pages,
  groups,
  idPrefix,
  pageAccess,
  toggleGroup,
  togglePage,
}: {
  pages: readonly Page[];
  groups: readonly string[];
  idPrefix: string;
  pageAccess: Set<string>;
  toggleGroup: (group: string, pages: Page[]) => void;
  togglePage: (key: string) => void;
}) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  return (
    <div className="space-y-3 border rounded-md p-3 max-h-48 overflow-y-auto">
      {groups.map((group) => {
        const groupPages = pages.filter((page) => page.group === group);
        const chosen = groupPages.filter((page) => pageAccess.has(page.key)).length;
        return (
          <div key={group} className="space-y-1.5">
            <div className="flex items-center gap-2">
              <CheckboxRow
                heading
                checked={chosen === groupPages.length}
                onCheckedChange={() => toggleGroup(group, groupPages)}
                data-testid={`checkbox-${idPrefix}group-${group.toLowerCase().replace(/\s+/g, "-")}`}
              >
                {group}
              </CheckboxRow>
              {chosen > 0 && chosen < groupPages.length && (
                <Badge variant="secondary" className="text-xs">
                  {t("settings-users.partial")}
                </Badge>
              )}
            </div>
            <div className="ms-6 grid grid-cols-1 md:grid-cols-2 gap-1">
              {groupPages.map((page) => (
                <CheckboxRow
                  key={page.key}
                  checked={pageAccess.has(page.key)}
                  onCheckedChange={() => togglePage(page.key)}
                  data-testid={`checkbox-${idPrefix}page-${page.key.replace(/\//g, "-")}`}
                >
                  {page.label}
                </CheckboxRow>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
