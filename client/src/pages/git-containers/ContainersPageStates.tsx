/** What the Containers OTW page shows while its list is not there yet. */
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitContainersCatalog } from "@/i18n/catalog/git-containers";

export function ContainersLoadError(props: { embedded?: boolean; error: unknown; refetch: () => void }) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <div className="flex flex-col h-full overflow-hidden">
      {!props.embedded && (
        <PageHeader
          title={t("git-containers.containersOtw")}
          subtitle={t("git-containers.activeContainerLogisticsAnd")}
        />
      )}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="text-center space-y-2">
          <AlertTriangle className="h-8 w-8 text-destructive-soft-foreground mx-auto" />
          <p className="text-sm font-medium">{t("git-containers.failedLoadContainers")}</p>
          <p className="text-xs text-muted-foreground">
            {props.error instanceof Error ? props.error.message : t("git-containers.unknownError")}
          </p>
          <Button variant="outline" size="sm" onClick={props.refetch} data-testid="button-containers-retry">
            {t("git-containers.tryAgain")}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ContainersLoading({ embedded }: { embedded?: boolean }) {
  const { t } = useModuleTranslation(gitContainersCatalog);
  return (
    <div className="flex flex-col h-full overflow-hidden">
      {!embedded && (
        <PageHeader
          title={t("git-containers.containersOtw")}
          subtitle={t("git-containers.activeContainerLogisticsAnd")}
        />
      )}
      <div className="flex-1 flex items-center justify-center">
        <p className="text-sm text-muted-foreground">{t("git-containers.loadingContainers")}</p>
      </div>
    </div>
  );
}
