import { useState } from "react";
import { type CostCenterActivity, readCostCenterApi } from "@/api/costCentersApi";
import { useLoadedPages } from "@/hooks/use-loaded-pages";

const ACTIVITY_PAGE_SIZE = 50;
type ActivityRow = CostCenterActivity["activity"][number];
const rowsOf = (response: CostCenterActivity) => response.activity;
const rowKey = (row: ActivityRow) => row.id;
const merge = (first: CostCenterActivity, activity: ActivityRow[]): CostCenterActivity => ({ ...first, activity });

export interface CenterActivityOptions {
  baseUrl: string;
  companyId: number | undefined;
  selectedId: number | null;
  activityFrom: string;
  activityTo: string;
}

/** The charges of one cost center, starting over whenever another center or period is chosen. */
export function useCenterActivity(options: CenterActivityOptions) {
  const { baseUrl, companyId, selectedId, activityFrom, activityTo } = options;
  const [page, setPage] = useState(1);
  const query = useLoadedPages({
    page,
    onPageChange: setPage,
    scope: JSON.stringify([companyId, selectedId, activityFrom, activityTo]),
    rowsOf,
    rowKey,
    merge,
    pageQuery: (requestedPage) => {
      const offset = (requestedPage - 1) * ACTIVITY_PAGE_SIZE;
      return {
        queryKey: [baseUrl, companyId, selectedId, "activity", offset, activityFrom, activityTo],
        queryFn: () =>
          readCostCenterApi<CostCenterActivity>(
            `${baseUrl}/${selectedId}/activity?limit=${ACTIVITY_PAGE_SIZE}&offset=${offset}` +
              (activityFrom ? "&fromDate=" + activityFrom : "") +
              (activityTo ? "&toDate=" + activityTo : "")
          ),
        enabled: !!companyId && !!selectedId,
      };
    },
  });
  return {
    activity: query.data,
    loadingActivity: query.isLoading,
    activityPager: query.pager,
    hasMoreActivity: query.lastPage?.activity.length === ACTIVITY_PAGE_SIZE,
  };
}
