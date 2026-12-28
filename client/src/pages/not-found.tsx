import { FileQuestion } from "lucide-react";
import { Link } from "wouter";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";

export default function NotFound() {
  const { t } = useModuleTranslation(shellCatalog);
  return (
    <div className="w-full p-3 sm:p-6">
      <PageHeader title={t("shell.t404PageNotFound")} />
      <Card>
        <CardContent className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <FileQuestion className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="max-w-md text-sm text-muted-foreground">{t("shell.pageMovedOrMistyped")}</p>
          <Button asChild className="mt-2">
            <Link href="/">{t("shell.goToHomePage")}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
