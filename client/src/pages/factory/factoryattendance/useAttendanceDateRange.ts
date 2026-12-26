import { useState } from "react";
import { attendanceToday } from "./attendanceEditPolicy";

/** The days shown for one person; it opens on today. */
export function useAttendanceDateRange() {
  const [startDate, setStartDate] = useState<string>(attendanceToday);
  const [endDate, setEndDate] = useState<string>(attendanceToday);
  return { startDate, setStartDate, endDate, setEndDate };
}
