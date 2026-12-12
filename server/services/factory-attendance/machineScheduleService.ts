import { and, asc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { employees, factoryAttendanceShiftDays, factoryWorkers, locations } from "@shared/schema";
import type { Database, DbTransaction } from "../../db";
import type { MachineScheduleInput } from "@shared/factoryMachineAttendanceContract";
import { writeAuditEvent } from "../audit";
import { AttendanceDeviceError } from "./deviceManagement";
import { addCalendarDays, enumerateDates, shiftWindow } from "./machineDayCalculation";
import { validDeviceTimezone } from "./taPushProtocol";

export const scheduleTable = factoryAttendanceShiftDays;
export const personKey = (row: { workerId: number | null; employeeId: number | null }) =>
  row.workerId === null ? "employee:" + row.employeeId : "worker:" + row.workerId;
export type ReviewActor = { userId: string; username: string };

export async function lockMachineAttendanceCompany(tx: DbTransaction, companyId: number) {
  const key = "factory-payroll-company:" + companyId;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key})::bigint)`);
}

export async function saveMachineSchedule(
  db: Database,
  companyId: number,
  companyType: string,
  actor: ReviewActor,
  input: MachineScheduleInput
) {
  let dates: string[];
  try {
    dates = enumerateDates(input.from, input.to);
  } catch (error) {
    throw new AttendanceDeviceError(error instanceof Error ? error.message : "Invalid period");
  }
  if (!validDeviceTimezone(input.timezone) || input.startMinute === input.endMinute) {
    throw new AttendanceDeviceError("Valid timezone and different shift start/end times required");
  }
  const span = (input.endMinute - input.startMinute + 1440) % 1440;
  if (input.breakMinutes >= span || input.halfDayMinutes > span - input.breakMinutes) {
    throw new AttendanceDeviceError("Break or half-day threshold exceeds the scheduled shift");
  }
  const keys = input.people.map((person) => person.kind + ":" + person.personId);
  if (new Set(keys).size !== keys.length) throw new AttendanceDeviceError("Duplicate selected person");
  const workerIds = input.people.filter((person) => person.kind === "worker").map((person) => person.personId);
  const employeeIds = input.people.filter((person) => person.kind === "employee").map((person) => person.personId);
  const selectedDates = dates.filter((date) => input.weekdays.includes(new Date(date + "T00:00:00Z").getUTCDay()));
  if (!selectedDates.length) throw new AttendanceDeviceError("No dates match the selected weekdays");
  return db.transaction(async (tx) => {
    await lockMachineAttendanceCompany(tx, companyId);
    const [location] = await tx
      .select({ id: locations.id })
      .from(locations)
      .where(and(eq(locations.companyId, companyId), eq(locations.id, input.locationId), eq(locations.active, true)))
      .limit(1);
    if (!location) throw new AttendanceDeviceError("Location is not active in this Factory");
    const workers = workerIds.length
      ? await tx
          .select({ id: factoryWorkers.id })
          .from(factoryWorkers)
          .where(
            and(
              eq(factoryWorkers.companyId, companyId),
              eq(factoryWorkers.active, true),
              inArray(factoryWorkers.id, workerIds)
            )
          )
      : [];
    const employeeRows = employeeIds.length
      ? await tx
          .select({ id: employees.id })
          .from(employees)
          .where(
            and(
              eq(employees.companyId, companyId),
              eq(employees.active, true),
              eq(employees.employeeType, "Employee"),
              isNull(employees.deletedAt),
              inArray(employees.id, employeeIds)
            )
          )
      : [];
    if (workers.length !== workerIds.length || employeeRows.length !== employeeIds.length) {
      throw new AttendanceDeviceError("Every selected person must be active in this Factory");
    }
    const existing = await tx
      .select()
      .from(scheduleTable)
      .where(
        and(
          eq(scheduleTable.companyId, companyId),
          gte(scheduleTable.workDate, addCalendarDays(input.from, -2)),
          lte(scheduleTable.workDate, addCalendarDays(input.to, 2)),
          or(
            workerIds.length ? inArray(scheduleTable.workerId, workerIds) : undefined,
            employeeIds.length ? inArray(scheduleTable.employeeId, employeeIds) : undefined
          )
        )
      )
      .orderBy(asc(scheduleTable.id))
      .for("update");
    const existingByKey = new Map(existing.map((day) => [personKey(day) + ":" + day.workDate, day]));
    const now = new Date();
    const newRows: (typeof scheduleTable.$inferInsert)[] = [];
    const replacements: { id: number; values: typeof scheduleTable.$inferInsert }[] = [];
    for (const person of input.people) {
      for (const workDate of selectedDates) {
        const key = person.kind + ":" + person.personId + ":" + workDate;
        const old = existingByKey.get(key);
        if (old && (!input.replaceUnapproved || old.approvedAt)) {
          throw new AttendanceDeviceError("Schedule already exists or was approved for " + key, 409);
        }
        const values = {
          companyId,
          companyType,
          workerId: person.kind === "worker" ? person.personId : null,
          employeeId: person.kind === "employee" ? person.personId : null,
          workDate,
          locationId: input.locationId,
          timezone: input.timezone,
          shiftName: input.shiftName,
          dayKind: input.dayKind,
          startMinute: input.startMinute,
          endMinute: input.endMinute,
          graceMinutes: input.graceMinutes,
          breakMinutes: input.breakMinutes,
          halfDayMinutes: input.halfDayMinutes,
          createdBy: actor.userId,
          updatedAt: now,
        };
        if (!shiftWindow(values)) throw new AttendanceDeviceError("Shift boundary is ambiguous on " + workDate);
        if (old) replacements.push({ id: old.id, values });
        else newRows.push(values);
      }
    }
    const replaced = new Set(replacements.map((row) => row.id));
    const proposed = [
      ...existing.filter((day) => !replaced.has(day.id)),
      ...newRows,
      ...replacements.map((row) => row.values),
    ].filter((day) => day.dayKind === "work");
    const byPerson = new Map<string, Array<{ captureStart: number; captureEnd: number }>>();
    for (const day of proposed) {
      const window = shiftWindow({
        workDate: day.workDate,
        timezone: day.timezone,
        dayKind: day.dayKind,
        startMinute: day.startMinute,
        endMinute: day.endMinute,
        graceMinutes: day.graceMinutes ?? 0,
        breakMinutes: day.breakMinutes ?? 0,
        halfDayMinutes: day.halfDayMinutes ?? 0,
      });
      if (!window) throw new AttendanceDeviceError("Existing shift has ambiguous boundaries");
      const key = personKey({ workerId: day.workerId ?? null, employeeId: day.employeeId ?? null });
      const list = byPerson.get(key) ?? [];
      list.push(window);
      byPerson.set(key, list);
    }
    for (const [key, windows] of byPerson) {
      windows.sort((a, b) => a.captureStart - b.captureStart);
      if (windows.some((window, index) => index > 0 && window.captureStart <= windows[index - 1].captureEnd)) {
        throw new AttendanceDeviceError(
          "Overlapping scan windows for " + key + "; use a non-overlapping schedule",
          409
        );
      }
    }
    for (const replacement of replacements) {
      const { createdBy: _createdBy, ...values } = replacement.values;
      await tx
        .update(scheduleTable)
        .set(values)
        .where(and(eq(scheduleTable.companyId, companyId), eq(scheduleTable.id, replacement.id)));
    }
    for (let index = 0; index < newRows.length; index += 250) {
      await tx.insert(scheduleTable).values(newRows.slice(index, index + 250));
    }
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        action: "create",
        tableName: "factory_attendance_shift_days",
        recordIdentifier: input.from + " to " + input.to,
        changes: {
          created: { new: newRows.length },
          replaced: { new: replacements.length },
          shift: { new: input.shiftName },
          people: { new: keys },
          dayKind: { new: input.dayKind },
        },
      },
      tx
    );
    return { created: newRows.length, replaced: replacements.length };
  });
}
