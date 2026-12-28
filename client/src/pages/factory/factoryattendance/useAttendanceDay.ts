import { useState } from "react";
import { linkedDate, useLinkParams } from "@/hooks/use-link-params";
import { attendanceToday } from "./attendanceEditPolicy";

/** The day attendance is shown for: the one named in the link that opened the page, otherwise today. */
export function useAttendanceDay() {
  const { date } = useLinkParams(["date"]);
  return useState<string>(() => linkedDate(date) ?? attendanceToday());
}
