// Extracted from ./LabelBannersSettings.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ImageIcon } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function LabelBannersSettingsCard() {
  const { t } = useModuleTranslation(factoryStockCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ImageIcon className="h-4 w-4 text-muted-foreground" />
          {t("factory-stock.howThisWorks")}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground space-y-2">
        <p>{t("factory-stock.eachColorSlotMaps")}</p>
        <p>{t("factory-stock.builtInColorsPurple")}</p>
        <p>{t("factory-stock.forTheNewSide")}</p>
      </CardContent>
    </Card>
  );
}
