import { z } from "zod";
const uuid = z.string().uuid();
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const timezone = z
  .string()
  .min(1)
  .max(100)
  .refine((v) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: v });
      return true;
    } catch {
      return false;
    }
  });
export const recurrenceSchema = z.discriminatedUnion("frequency", [
  z.object({ frequency: z.literal("daily"), time }).strict(),
  z
    .object({
      frequency: z.literal("weekly"),
      time,
      weekdays: z
        .array(z.number().int().min(0).max(6))
        .min(1)
        .max(7)
        .refine((v) => new Set(v).size === v.length),
    })
    .strict(),
  z
    .object({
      frequency: z.literal("monthly"),
      time,
      day: z.union([z.number().int().min(1).max(31), z.literal("last")]),
    })
    .strict(),
]);
const config = {
  name: z.string().trim().min(1).max(200),
  templateId: uuid,
  versionId: uuid,
  timezone,
  recurrence: recurrenceSchema,
};
export const createScheduleSchema = z.object(config).strict();
export const updateScheduleSchema = z
  .object({ ...config, scheduleId: uuid, expectedUpdatedAt: z.string().datetime({ offset: true }) })
  .strict();
export const setScheduleEnabledSchema = z
  .object({
    scheduleId: uuid,
    templateId: uuid,
    expectedUpdatedAt: z.string().datetime({ offset: true }),
    enabled: z.boolean(),
  })
  .strict();
export const listSchedulesSchema = z
  .object({ templateId: uuid, after: uuid.optional(), limit: z.number().int().min(1).max(100).default(50) })
  .strict();
export type ScheduleRecurrence = z.output<typeof recurrenceSchema>;
export const SCHEDULE_LIMITS = { catchupHours: 36, leaseMs: 15 * 60 * 1000, batch: 20, maxSchedules: 100 } as const;
