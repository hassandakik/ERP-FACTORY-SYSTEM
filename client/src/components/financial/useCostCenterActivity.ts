import { useState } from "react";
import { readCostCenterApi } from "@/api/costCentersApi";
import { useLoadedPages } from "@/hooks/use-loaded-pages";
import type { Activity } from "./useCostCenterReportsStateHelpers";

const ACTIVITY_PAGE_SIZE = 50;
type ActivityPage = { activity: Activity[] };
const activityRows = (response: ActivityPage) => response.activity;
const activityRowKey = (row: Activity) => row.companyId + ":" + row.id;
const mergeActivity = (_first: ActivityPage, activity: Activity[]): ActivityPage => ({ activity });

export interface CostCenterActivityOptions {
  baseUrl: string;
  companyId: number | undefined;
  consolidated: boolean;
  params: string;
  enabled: boolean;
}

/** The charges behind a cost center report, fifty more each time the reader nears the end. */
export function useCostCenterActivity(options: CostCenterActivityOptions) {
  const { baseUrl, companyId, consolidated, params, enabled } = options;
  const [activityPage, setActivityPage] = useState(1);
  const activityUrl = baseUrl + (consolidated ? "/reports/consolidated/activity" : "/reports/activity") + "?" + params;
  const query = useLoadedPages({
    page: activityPage,
    onPageChange: setActivityPage,
    scope: activityUrl,
    rowsOf: activityRows,
    rowKey: activityRowKey,
    merge: mergeActivity,
    pageQuery: (page) => {
      const offset = (page - 1) * ACTIVITY_PAGE_SIZE;
      return {
        queryKey: [baseUrl, companyId, "phase6", "activity", consolidated, params, offset],
        queryFn: () => readCostCenterApi<ActivityPage>(`${activityUrl}&limit=${ACTIVITY_PAGE_SIZE}&offset=${offset}`),
        enabled,
        staleTime: 30000,
      };
    },
  });
  return {
    activity: query.data,
    activityLoading: query.isLoading,
    activityError: query.error,
    setActivityPage,
    activityPager: {
      ...query.pager,
      loadedCount: query.data?.activity.length ?? 0,
      hasMore: query.lastPage?.activity.length === ACTIVITY_PAGE_SIZE,
    },
  };
}
