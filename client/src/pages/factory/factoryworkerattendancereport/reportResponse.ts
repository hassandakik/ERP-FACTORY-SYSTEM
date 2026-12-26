import type { AttendanceReportData } from "./types";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";

/**
 * API responses can be replaced by an upstream HTML 502/503 page or the SPA
 * index.html when a backend route is missing. Never feed that markup to JSON.parse.
 */
export class AttendanceReportRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryable: boolean
  ) {
    super(message);
    this.name = "AttendanceReportRequestError";
  }
}

/** The fields the report page cannot render without; the rest are read defensively. */
function hasAttendanceReportShape(
  record: Record<string, unknown> | null
): record is Record<string, unknown> & AttendanceReportData {
  return (
    !!record &&
    Array.isArray(record.dates) &&
    Array.isArray(record.workers) &&
    typeof record.startDate === "string" &&
    typeof record.endDate === "string" &&
    !!record.totals &&
    typeof record.totals === "object"
  );
}

export async function readAttendanceReportResponse(response: Response): Promise<AttendanceReportData> {
  const status = response.status;
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("application/json") && !contentType.includes("+json")) {
    throw new AttendanceReportRequestError(
      status >= 500
        ? factoryStaffText("factory-staff.attendanceReportServerIsTemporarily", { status })
        : factoryStaffText("factory-staff.attendanceReportApiReturnedA", { status }),
      status,
      status >= 500
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AttendanceReportRequestError(
      factoryStaffText("factory-staff.attendanceReportReturnedAnInvalid", { status }),
      status,
      status >= 500
    );
  }

  const record =
    payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;

  if (!response.ok) {
    throw new AttendanceReportRequestError(
      typeof record?.message === "string" && record.message.trim()
        ? record.message
        : factoryStaffText("factory-staff.unableToLoadAttendanceReport", { status }),
      status,
      status === 429 || status >= 500
    );
  }

  if (!hasAttendanceReportShape(record)) {
    throw new AttendanceReportRequestError(
      factoryStaffText("factory-staff.attendanceReportResponseIsIncomplete"),
      status,
      false
    );
  }

  return record;
}
