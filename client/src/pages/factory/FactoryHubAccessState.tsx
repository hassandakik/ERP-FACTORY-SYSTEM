import type { UseQueryResult } from "@tanstack/react-query";
import type { FactoryMyAccess } from "@shared/apiTypes";
import { ErrorState, LoadingState } from "@/components/ui/page-state";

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
        title="Factory access could not be loaded"
        actionLabel="Try again"
        actionPending={query.isFetching}
        onAction={() => void query.refetch()}
      />
    );
  }

  return <LoadingState className={className} title="Loading Factory access" data-testid={loadingTestId} />;
}
