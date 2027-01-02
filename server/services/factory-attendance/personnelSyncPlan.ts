import type { AttendancePersonOption } from "@shared/factoryAttendanceDeviceContract";
import { validDevicePin } from "./taPushProtocol";

type PersonRef = Pick<AttendancePersonOption, "kind" | "id">;
type Mapping = { deviceUserId: string; workerId: number | null; employeeId: number | null; active: boolean };

export type VerifiedDeviceRoster = {
  complete: boolean;
  observedAt: number;
  pins: readonly string[];
};
export type PersonnelSyncPlan =
  | { person: AttendancePersonOption; status: "create"; pin: string }
  | { person: AttendancePersonOption; status: "linked" | "retired" | "conflict" | "missing"; pin: string }
  | { person: AttendancePersonOption; status: "invalid-name" };

function personKey(person: PersonRef) {
  return `${person.kind}:${person.id}`;
}

function mappingKey(mapping: Mapping) {
  return mapping.workerId === null ? `employee:${mapping.employeeId}` : `worker:${mapping.workerId}`;
}

export function validPersonnelName(name: string, maxNameBytes: number): boolean {
  return (
    Number.isSafeInteger(maxNameBytes) &&
    maxNameBytes > 0 &&
    name.trim().length > 0 &&
    Buffer.byteLength(name, "utf8") <= maxNameBytes &&
    !/[\p{Cc}\p{Cf}=]/u.test(name)
  );
}

/** Conservative numeric allocator; never reuses physical, historical or retired PINs. */
function allocatePin(used: Set<string>, maxPin: number) {
  for (let index = 1; index <= maxPin; index++) {
    const pin = String(index);
    if (used.has(pin)) continue;
    used.add(pin);
    return pin;
  }
  throw new Error("Device PIN capacity exhausted");
}

function canonicalPin(pin: string) {
  return /^\d+$/.test(pin) ? pin.replace(/^0+(?=\d)/, "") : pin;
}

function existingPlan(person: AttendancePersonOption, mappings: Mapping[], devicePins: Set<string>): PersonnelSyncPlan {
  const active = mappings.filter((mapping) => mapping.active);
  const pin = (active[0] ?? mappings[0]).deviceUserId;
  if (active.length > 1) return { person, status: "conflict", pin };
  if (!active.length) return { person, status: "retired", pin };
  return { person, status: devicePins.has(pin) ? "linked" : "missing", pin };
}

type PlanningInput = {
  roster: VerifiedDeviceRoster;
  now: number;
  personnel: readonly AttendancePersonOption[];
  mappings: readonly Mapping[];
  historicalPins: readonly string[];
  maxPin: number;
  maxNameBytes: number;
};

function validatePlanningInput(input: PlanningInput) {
  const { roster, now, mappings, historicalPins, maxPin } = input;
  const age = now - roster.observedAt;
  if (!roster.complete || !Number.isFinite(age) || age < 0 || age > 60_000) {
    throw new Error("A current complete device roster is required");
  }
  if (!Number.isSafeInteger(maxPin) || maxPin < 1 || maxPin > 999_999_999) throw new Error("Invalid PIN range");
  const allPins = [...roster.pins, ...mappings.map((mapping) => mapping.deviceUserId), ...historicalPins];
  if (allPins.some((pin) => !validDevicePin(pin))) throw new Error("Invalid roster PIN");
  return allPins;
}

/**
 * Pure pilot planning only. A caller must acquire an authenticated, complete device roster,
 * then reserve these PINs transactionally before delivering any command.
 * Existing physical users are never updated or linked by name.
 */
export function planPersonnelSync(input: PlanningInput): PersonnelSyncPlan[] {
  const { roster, personnel, mappings, maxPin, maxNameBytes } = input;
  const allPins = validatePlanningInput(input);
  const devicePins = new Set(roster.pins);
  const used = new Set(allPins.map(canonicalPin));
  const byPerson = new Map<string, Mapping[]>();
  for (const mapping of mappings) {
    const key = mappingKey(mapping);
    byPerson.set(key, [...(byPerson.get(key) ?? []), mapping]);
  }
  const uniquePersonnel = new Map(personnel.map((person) => [personKey(person), person]));
  return [...uniquePersonnel.values()].map((person) => {
    const prior = byPerson.get(personKey(person));
    if (prior?.length) return existingPlan(person, prior, devicePins);
    if (!validPersonnelName(person.name, maxNameBytes)) return { person, status: "invalid-name" };
    return { person, status: "create", pin: allocatePin(used, maxPin) };
  });
}
