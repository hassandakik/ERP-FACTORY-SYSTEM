import { FileQuestion } from "lucide-react";
import { Link } from "wouter";
import { PageHeadingContext } from "@/components/pageHeaderLevel";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";
import { useContext } from "react";

export default function NotFound() {
  const { t } = useModuleTranslation(shellCatalog);
  const Heading = useContext(PageHeadingContext);
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <FileQuestion className="h-6 w-6" aria-hidden="true" />
          </span>
          <Heading className="text-xl font-bold tracking-tight">{t("shell.t404PageNotFound")}</Heading>
          <p className="text-sm text-muted-foreground">{t("shell.pageMovedOrMistyped")}</p>
          <Button asChild className="mt-2">
            <Link href="/">{t("shell.goToHomePage")}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
