// Extracted from ./FactorySettingsView.tsx
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowRight, Images } from "lucide-react";
import type { useFactorySettingsViewBindings } from "./useFactorySettingsViewBindings";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

export function FactorySettingsLabelBannersCard({
  navigate,
}: {
  navigate: ReturnType<typeof useFactorySettingsViewBindings>["navigate"];
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Images className="h-5 w-5 text-muted-foreground" />
          {t("factory-setup.labelBannerImages")}
        </CardTitle>
        <CardDescription>{t("factory-setup.manageTheUploadedHeader")}</CardDescription>
      </CardHeader>
      <CardContent className="pt-0">
        <Button
          variant="outline"
          onClick={() => navigate("/factory/label-banners")}
          data-testid="button-open-label-banners"
        >
          <Images className="h-4 w-4 me-2" />
          {t("factory-setup.manageLabelBanners")}
          <ArrowRight className="h-4 w-4 ms-2 rtl:-scale-x-100" />
        </Button>
      </CardContent>
    </Card>
  );
}
