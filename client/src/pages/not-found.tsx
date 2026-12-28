import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

export default function NotFound() {
  const { t } = useModuleTranslation(shellCatalog);
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-muted">
      <Card className="w-full max-w-md mx-4">
        <CardContent className="pt-6">
          <div className="flex mb-4 gap-2">
            <AlertCircle className="h-8 w-8 text-destructive-soft-foreground" />
            <PageHeader title={t("shell.t404PageNotFound")} />
          </div>

          <p className="mt-4 text-sm text-muted-foreground">{t("shell.didYouForgetTo")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
