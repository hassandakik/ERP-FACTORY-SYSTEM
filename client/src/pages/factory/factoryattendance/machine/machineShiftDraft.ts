import type { MachineAttendanceReport, MachineScheduleInput } from "@shared/factoryMachineAttendanceContract";

/** The shift form as typed; numbers and times stay text until it is submitted. */
export type ShiftDraft = Pick<
  MachineScheduleInput,
  "from" | "to" | "timezone" | "shiftName" | "dayKind" | "weekdays" | "replaceUnapproved"
> &
  Record<"locationId" | "start" | "end" | "grace" | "breakMinutes" | "halfDay", string>;
export type SchedulePerson = MachineAttendanceReport["people"][number];

export const MAX_PEOPLE = 100;
export const scheduleKey = (person: SchedulePerson) => person.kind + ":" + person.personId;

export const initialShiftDraft = (from: string, to: string): ShiftDraft => ({
  from,
  to,
  locationId: "",
  timezone: "Asia/Beirut",
  shiftName: "Day",
  dayKind: "work",
  start: "08:00",
  end: "17:00",
  grace: "10",
  breakMinutes: "0",
  halfDay: "0",
  weekdays: [0, 1, 2, 3, 4, 5, 6],
  replaceUnapproved: false,
});

const toMinute = (value: string) => {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
};

export function toScheduleInput(
  companyId: number,
  people: readonly SchedulePerson[],
  draft: ShiftDraft
): MachineScheduleInput {
  const { locationId, start, end, grace, breakMinutes, halfDay, ...unchanged } = draft;
  return {
    ...unchanged,
    action: "schedule",
    companyId,
    people: people.map(({ kind, personId }) => ({ kind, personId })),
    locationId: Number(locationId),
    startMinute: toMinute(start),
    endMinute: toMinute(end),
    graceMinutes: Number(grace),
    breakMinutes: Number(breakMinutes),
    halfDayMinutes: Number(halfDay),
  };
}
