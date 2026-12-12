/**
 * TA Push attendance-only wire adapter. Never accepts enrollment photos or templates.
 * The local wall time is kept even when a DST ambiguity prevents normalization.
 */
const pinPattern = /^[A-Za-z0-9_-]{1,64}$/;
const serialPattern = /^[A-Za-z0-9_-]{1,80}$/;
export const MAX_ATTLOG_BYTES = 128 * 1024;
export const MAX_ATTLOG_RECORDS = 1000;

export function validDeviceSerial(value: unknown): value is string {
  return typeof value === "string" && serialPattern.test(value);
}

export function validDevicePin(value: unknown): value is string {
  return typeof value === "string" && pinPattern.test(value);
}

export function validDeviceTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value === "UTC" || value.includes("/");
  } catch {
    return false;
  }
}

export type AttendancePunch = {
  deviceUserId: string;
  deviceLocalAt: string;
  punchState: number;
  verifyMode: number;
  workCode: string;
};

function wallEpoch(value: string): number {
  if (!/^20\d\d-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)) throw new Error("Invalid device timestamp");
  const time = Date.parse(value.replace(" ", "T") + "Z");
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 19).replace("T", " ") !== value) {
    throw new Error("Invalid device timestamp");
  }
  return time;
}

export function parseAttendanceLog(body: string): AttendancePunch[] {
  if (Buffer.byteLength(body, "utf8") > MAX_ATTLOG_BYTES) throw new Error("Attendance batch too large");
  const lines = body
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => line.length > 0);
  if (lines.length > MAX_ATTLOG_RECORDS) throw new Error("Too many attendance records");
  return lines.map((line) => {
    const fields = line.split("\t");
    if (fields.length < 4 || fields.length > 7) throw new Error("Unsupported attendance record");
    const [rawPin, deviceLocalAt, rawState, rawVerify, workCode = ""] = fields;
    const deviceUserId = rawPin.startsWith("PIN=") ? rawPin.slice(4) : rawPin;
    if (!validDevicePin(deviceUserId)) throw new Error("Invalid device PIN");
    wallEpoch(deviceLocalAt);
    if (!/^\d{1,3}$/.test(rawState) || !/^\d{1,3}$/.test(rawVerify)) throw new Error("Invalid attendance code");
    if (!/^[A-Za-z0-9_-]{0,32}$/.test(workCode) || fields.slice(5).some((field) => !/^\d{0,10}$/.test(field))) {
      throw new Error("Unsupported attendance fields");
    }
    return { deviceUserId, deviceLocalAt, punchState: Number(rawState), verifyMode: Number(rawVerify), workCode };
  });
}

function formatter(timezone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
}

function wallAt(format: Intl.DateTimeFormat, instant: number): string {
  const parts = Object.fromEntries(format.formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

export function createAttendanceTimeResolver(timezone: string): (wall: string) => Date | null {
  const format = formatter(timezone);
  return (wall) => {
    const naive = wallEpoch(wall);
    const offsets = new Set(
      [-36, -12, 0, 12, 36].map((hours) => {
        const sample = naive + hours * 3_600_000;
        return Date.parse(wallAt(format, sample).replace(" ", "T") + "Z") - sample;
      })
    );
    const matches = [...offsets].map((offset) => naive - offset).filter((instant) => wallAt(format, instant) === wall);
    return matches.length === 1 ? new Date(matches[0]) : null;
  };
}

export function attendanceOptions(serial: string): string {
  if (!validDeviceSerial(serial)) throw new Error("Invalid serial");
  // Keep all clock data until it is acknowledged. Never request biometrics or issue destructive commands.
  return [
    `GET OPTION FROM: ${serial}`,
    "ATTLOGStamp=None",
    "ErrorDelay=60",
    "Delay=30",
    "TransTimes=00:00;12:00",
    "TransInterval=1",
    "TransFlag=TransData AttLog",
    "Realtime=1",
    "Encrypt=None",
    "ServerVer=2.2.14",
    "PushProtVer=2.2.14",
    "",
  ].join("\n");
}
