import { balePrefix } from "@shared/baleArticleCodes";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { Props } from "./FactorySettingsCostAndAttendanceCards";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

export function BalePrefixCard({ model }: Props) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const { settings } = model;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Label htmlFor="bale-article-prefix">{t("factory-setup.baleArticleCodePrefix")}</Label>
        </CardTitle>
        <CardDescription>{t("factory-setup.appliesToNewCodes")}</CardDescription>
      </CardHeader>
      <CardContent>
        <select
          id="bale-article-prefix"
          className="h-10 w-full max-w-xs rounded-md border border-input bg-background px-3 text-sm"
          value={balePrefix(model.selectedCompany?.name, settings.baleArticlePrefix)}
          onChange={(event) => {
            const prefix = event.target.value;
            if (prefix === "HMD" || prefix === "H&M") {
              model.setSettings((previous) => ({ ...previous, baleArticlePrefix: prefix }));
            }
          }}
        >
          <option value="HMD">HMD (HMD11001)</option>
          <option value="H&M">H&amp;M (H&amp;M11001)</option>
        </select>
      </CardContent>
    </Card>
  );
}
