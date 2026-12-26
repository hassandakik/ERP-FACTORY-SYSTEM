import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Undo2, X } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

interface ImportResultBannerProps {
  importResult: {
    updated: number;
    skipped: number;
    notFound: number;
    errors: string[];
    importId: string | null;
  } | null;
  setImportResult: React.Dispatch<
    React.SetStateAction<{
      updated: number;
      skipped: number;
      notFound: number;
      errors: string[];
      importId: string | null;
    } | null>
  >;
  undoImportMutation: {
    mutate: (id: string) => void;
    isPending: boolean;
  };
}

export function ImportResultBanner({ importResult, setImportResult, undoImportMutation }: ImportResultBannerProps) {
  const { t, tNode } = useModuleTranslation(gitContainersCatalog);
  if (!importResult) return null;

  return (
    <Card
      className="border-success-soft-border bg-green-50/50 dark:bg-green-900/10 animate-in fade-in slide-in-from-top-1 duration-300"
      data-testid="banner-import-result"
    >
      <CardContent className="p-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-success-soft-foreground shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-success-soft-foreground">
              {tNode("git-containers.importResultUpdated", {
                updated: importResult.updated,
                skipped: importResult.skipped,
                notFound: importResult.notFound,
              })}
            </p>
            {importResult.errors.length > 0 && (
              <p className="text-xs text-success-soft-foreground mt-0.5 truncate">
                {tNode("git-containers.errors", { errors: importResult.errors.join(", ") })}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {importResult.importId && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs bg-white dark:bg-slate-900 border-success-soft-border"
              onClick={() => {
                if (importResult.importId) undoImportMutation.mutate(importResult.importId);
              }}
              disabled={undoImportMutation.isPending}
              data-testid="button-undo-import"
            >
              <Undo2 className="h-3.5 w-3.5 me-1.5" />
              {t("git-containers.undoImport")}
            </Button>
          )}
          <Button
            aria-label={t("git-containers.close")}
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-success-soft-foreground hover:bg-success-soft"
            onClick={() => setImportResult(null)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
