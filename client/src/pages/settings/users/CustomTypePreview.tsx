import type { CustomUserType } from "@shared/customUserTypes";
import { customPermissions } from "@shared/customUserTypes";
import { customFactoryPages } from "@shared/customFactoryPages";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { customUserTypeText } from "@/i18n/customUserTypeTranslations";
import pageCatalog from "@shared/permissions-v2-page-catalog.json";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsUsersCatalog } from "@/i18n/catalog/settings-users";

export function CustomTypePreview({ entry }: { entry: CustomUserType }) {
  const { t } = useModuleTranslation(settingsUsersCatalog);
  const language = useApplicationLanguageCode();
  const tr = (key: Parameters<typeof customUserTypeText>[0]) => customUserTypeText(key, language);
  const labels = customPermissions.filter((item) => entry.grants.includes(item.key)).map((item) => item.label);
  const factory = customFactoryPages.filter((item) => entry.factoryPages?.includes(item.key)).map((item) => item.label);
  return (
    <details className="rounded border p-3">
      <summary className="cursor-pointer font-medium">{tr("preview")}</summary>
      <p className="py-2 text-sm text-muted-foreground">{tr("previewHint")}</p>
      <dl className="space-y-2 text-sm">
        <dt className="font-medium">
          {tr("permissions")} ({labels.length})
        </dt>
        <dd>{labels.join(", ") || tr("noPermissions")}</dd>
        <dt className="font-medium">{tr("factoryPages")}</dt>
        <dd>{entry.factoryPages === undefined ? tr("legacyMode") : factory.join(", ") || tr("noPermissions")}</dd>
        <dt className="font-medium">{t("settings-users.individualPageRoutes")}</dt>
        <dd>
          {entry.customRoutePaths === undefined
            ? tr("legacyMode")
            : entry.customRoutePaths.join(", ") || tr("noPermissions")}
        </dd>
        <dt className="font-medium">{tr("strictDataReads")}</dt>
        <dd>{entry.strictDataReads ? tr("strictDataReadsHint") : tr("legacyMode")}</dd>
        <dt className="font-medium">{t("settings-users.individualPageActions")}</dt>
        <dd>
          {entry.pageActionSignatures === undefined
            ? tr("legacyMode")
            : t("settings-users.selectedOperations", { count: entry.pageActionSignatures.length })}
        </dd>
        <dt className="font-medium">{tr("verifiedActions")}</dt>
        <dd>
          {entry.businessActions === undefined && tr("legacyMode")}
          {entry.businessActions?.length === 0 && tr("noActions")}
          <ul className="list-disc ps-5">
            {entry.businessActions?.map((grant) => (
              <li key={grant.resource + ":" + grant.action}>
                {pageCatalog.pages.find((page) => page.resource === grant.resource)?.label ?? grant.resource} ·{" "}
                {grant.action}
                {grant.action === "delete" &&
                  " · " + (grant.days === null ? tr("unlimitedDays") : grant.days + " " + tr("days"))}
              </li>
            ))}
          </ul>
        </dd>
      </dl>
    </details>
  );
}
