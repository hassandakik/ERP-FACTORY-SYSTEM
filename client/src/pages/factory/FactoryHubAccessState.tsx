import type { UseQueryResult } from "@tanstack/react-query";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { ErrorState, LoadingState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";

type FactoryAccessQuery = UseQueryResult<FactoryMyAccess>;

/** Wait for this before mounting a tab view that owns query-string state. */
export function isFactoryHubAccessReady(query: FactoryAccessQuery, companyId: number | undefined): boolean {
  return companyId !== undefined && query.isSuccess && !query.isPlaceholderData && query.data?.companyId === companyId;
}

export function FactoryHubAccessState({
  query,
  companyId,
  className = "m-4",
  loadingTestId,
}: {
  query: FactoryAccessQuery;
  companyId: number | undefined;
  className?: string;
  loadingTestId?: string;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  const wrongCompany =
    companyId !== undefined &&
    query.isSuccess &&
    !query.isPlaceholderData &&
    !query.isFetching &&
    query.data?.companyId !== companyId;

  if (query.isError || wrongCompany) {
    return (
      <ErrorState
        className={className}
        title={t("factory-setup.factoryAccessCouldNot")}
        actionLabel={t("factory-setup.tryAgain")}
        actionPending={query.isFetching}
        onAction={() => void query.refetch()}
      />
    );
  }

  return (
    <LoadingState className={className} title={t("factory-setup.loadingFactoryAccess")} data-testid={loadingTestId} />
  );
}
