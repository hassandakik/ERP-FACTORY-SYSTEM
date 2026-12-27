import type { PressingReportFilters } from "@shared/pressingReportContracts";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import { PRIVILEGED_ROLES } from "../../../lib/privilegedRoles";

// Individual worker history stays scoped. View Only can read company-wide reports but never correct scans.
export const MANAGER_ROLES = new Set<string>(PRIVILEGED_ROLES);

export type QueryCtx = { companyId: number; userId: string; supervisor: boolean; canCorrect: boolean };

type Param = string | number;

// All report dates are Beirut wall-clock dates derived from the immutable UTC
// confirmed_at instant, including historical rows recorded with UTC snapshots.
export const PRESSING_LOCAL_DATE_SQL = "(c.confirmed_at AT TIME ZONE '" + PRESSING_TIME_ZONE + "')::date";

export class ReportPermissionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => "\\" + c);
}

export function conditions(ctx: QueryCtx, filters: PressingReportFilters) {
  const args: Param[] = [ctx.companyId];
  const where: string[] = ["c.company_id = $1"];
  const push = (fragment: string, value: Param) => {
    args.push(value);
    where.push(fragment.replace("?", "$" + args.length));
  };
  if (!ctx.supervisor) {
    if (filters.userId && filters.userId !== ctx.userId) {
      throw new ReportPermissionError(403, "PRESSING_REPORT_FORBIDDEN", "Operators can view only their own records");
    }
    push("c.user_id = ?", ctx.userId);
  } else if (filters.userId) {
    push("c.user_id = ?", filters.userId);
  }
  // Calculate inclusive Beirut dates with timezone-aware boundaries. These
  // remain correct across the winter UTC+2 / summer UTC+3 DST transition
  // and preserve use of the confirmed_at index for large histories.
  if (filters.from) {
    if (filters.fromTime) {
      push(
        "c.confirmed_at >= (?::timestamp AT TIME ZONE '" + PRESSING_TIME_ZONE + "')",
        filters.from + " " + filters.fromTime
      );
    } else {
      push("c.confirmed_at >= (?::date::timestamp AT TIME ZONE '" + PRESSING_TIME_ZONE + "')", filters.from);
    }
  }
  if (filters.to) {
    if (filters.toTime) {
      // Inclusive ending minute: 14:30 includes scans through 14:30:59.999.
      push(
        "c.confirmed_at < ((?::timestamp + interval '1 minute') AT TIME ZONE '" + PRESSING_TIME_ZONE + "')",
        filters.to + " " + filters.toTime
      );
    } else {
      push("c.confirmed_at < ((?::date + 1)::timestamp AT TIME ZONE '" + PRESSING_TIME_ZONE + "')", filters.to);
    }
  }
  if (filters.asOf) push("c.confirmed_at <= ?::timestamptz", filters.asOf);
  if (filters.machineId) push("c.machine_id = ?", filters.machineId);
  if (filters.weightKg !== undefined) push("c.weight_kg = ?::numeric", filters.weightKg);
  if (filters.shiftId) push("c.shift_id = ?", filters.shiftId);
  if (filters.articleCode) push("c.article_code ILIKE ?", "%" + escapeLike(filters.articleCode) + "%");
  if (filters.search) {
    args.push("%" + escapeLike(filters.search) + "%");
    const ref = "$" + args.length;
    where.push(
      "(c.reference_number ILIKE " + ref + " OR c.article_code ILIKE " + ref + " OR c.product_name ILIKE " + ref + ")"
    );
  }
  return { args, where };
}

export function invalidDateTimeRange(
  filters: Pick<PressingReportFilters, "from" | "to" | "fromTime" | "toTime">
): boolean {
  return Boolean(
    (filters.fromTime && !filters.from) ||
    (filters.toTime && !filters.to) ||
    (filters.from &&
      filters.to &&
      (filters.from > filters.to ||
        (filters.from === filters.to && filters.fromTime && filters.toTime && filters.fromTime > filters.toTime)))
  );
}

export function statusPredicate(status: PressingReportFilters["status"]): string | null {
  if (status === "active") return "c.voided_at IS NULL";
  if (status === "voided") return "c.voided_at IS NOT NULL";
  return null;
}
