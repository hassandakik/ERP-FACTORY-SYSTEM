import { API } from "@/lib/api/endpoints";
import { toIsoLocalDate } from "@/lib/format/dates";
import { parseISO, subDays } from "date-fns";

export function mhdQuery(ids: number[], period: string, from: string, to: string, today: string) {
  if (!ids.length || ids.length > 20) return null;
  const params = new URLSearchParams({ projection: "mhd", companyIds: ids.join(",") });
  if (period === "custom") {
    if (!from || !to || from > to) return null;
    params.set("startDate", from);
    params.set("endDate", to);
  } else if (period !== "all") {
    params.set("startDate", toIsoLocalDate(subDays(parseISO(today), Number(period) - 1)));
    params.set("endDate", today);
  }
  return API.reports.itemMarketAnalysis.path + "?" + params.toString();
}
