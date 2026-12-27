/**
 * Dates printed in the PDFs, Excel files and messages the server makes.
 *
 * A file someone asks for follows the date format they chose in settings, like
 * the screens do. An automatic send has no reader whose setting applies, so it
 * spells the month out ("27 Dec 2026"), which reads the same everywhere.
 */
import { eq } from "drizzle-orm";
import { userPreferences } from "../../shared/schema/users";
import { db } from "../db";

type FileDateValue = Date | string | null | undefined;
export type FileDateFormat = "MM/DD/YYYY" | "DD/MM/YYYY" | "spelled";

export interface FileDates {
  /** The day, or "" when there is none. */
  day(value: FileDateValue): string;
  /** The day and the time, or "" when there is none. */
  dayTime(value: FileDateValue): string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (value: number) => String(value).padStart(2, "0");

/** A stored day ("2026-12-27") is read as that calendar day, never shifted by a time zone. */
function toDate(value: FileDateValue): Date | null {
  if (!value) return null;
  const day = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function fileDates(format: FileDateFormat): FileDates {
  const text = (date: Date) => {
    const [day, month, year] = [pad(date.getDate()), pad(date.getMonth() + 1), date.getFullYear()];
    if (format === "spelled") return `${day} ${MONTHS[date.getMonth()]} ${year}`;
    return format === "DD/MM/YYYY" ? `${day}/${month}/${year}` : `${month}/${day}/${year}`;
  };
  const day = (value: FileDateValue) => {
    const date = toDate(value);
    return date ? text(date) : "";
  };
  return {
    day,
    dayTime: (value) => {
      const date = toDate(value);
      return date ? `${text(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}` : "";
    },
  };
}

/** The dates for a file `userId` asked for; without a user, months are spelled out. */
export async function loadFileDates(userId: string | null | undefined): Promise<FileDates> {
  if (!userId) return fileDates("spelled");
  const [saved] = await db
    .select({ dateFormat: userPreferences.dateFormat })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return fileDates(saved?.dateFormat === "DD/MM/YYYY" ? "DD/MM/YYYY" : "MM/DD/YYYY");
}
