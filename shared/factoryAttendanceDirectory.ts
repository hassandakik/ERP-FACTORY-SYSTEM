import { z } from "zod";

export const MAX_DIRECTORY_USERS = 5000;
export const directoryUser = z.strictObject({
  deviceUserId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  name: z
    .string()
    .trim()
    .max(100)
    .refine((value) => !/[\p{Cc}\p{Cf}]/u.test(value)),
});
export const directoryBatch = z
  .array(directoryUser)
  .min(1)
  .max(1000)
  .refine((users) => new Set(users.map((user) => user.deviceUserId)).size === users.length);
export type DirectoryUser = z.infer<typeof directoryUser>;
export type DirectoryEntry = DirectoryUser & { seenAt: string };
export type DirectoryOption = DirectoryEntry & {
  workerId: number | null;
  employeeId: number | null;
  mappingActive: boolean | null;
};
