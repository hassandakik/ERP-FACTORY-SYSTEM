import { formatDatePattern as format } from "@/lib/format/dates";
import { erpEndpoints } from "@/lib/api/erpEndpoints";
import { parseISO, subDays } from "date-fns";

export function mhdQuery(ids: number[], period: string, from: string, to: string, today: string) {
  if (!ids.length || ids.length > 20) return null;
  const params = new URLSearchParams({ projection: "mhd", companyIds: ids.join(",") });
  if (period === "custom") {
    if (!from || !to || from > to) return null;
    params.set("startDate", from);
    params.set("endDate", to);
  } else if (period !== "all") {
    params.set("startDate", format(subDays(parseISO(today), Number(period) - 1), "yyyy-MM-dd"));
    params.set("endDate", today);
  }
  return erpEndpoints.marketAnalysis + params.toString();
}
