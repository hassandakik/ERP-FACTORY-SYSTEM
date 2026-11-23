import { z } from "zod";
import { insertUserCompanyRoleSchema, insertUserSchema } from "@shared/schema";
import { emptyBody, stringIdParams, stringParam, type RequestSchemas } from "../../lib/validateRequest";

export const createUserInput = { body: insertUserSchema.strict() } satisfies RequestSchemas;

// The users columns an administrator may change. A password is rotated through
// replacePasswordAndRevokeSessions, never written by updateUser.
export const updateUserInput = {
  params: stringIdParams,
  body: z.strictObject({
    username: z.string().optional(),
    password: z.string().optional(),
    active: z.boolean().optional(),
    chatbotEnabled: z.boolean().optional(),
    hiddenErpCostFields: z.array(z.string()).optional(),
  }),
} satisfies RequestSchemas;

export const deleteUserInput = { params: stringIdParams, body: emptyBody } satisfies RequestSchemas;

// Missing passwords still reach the handlers' own messages.
export const changePasswordInput = {
  body: z.strictObject({ currentPassword: z.string().optional(), newPassword: z.string().optional() }),
} satisfies RequestSchemas;

export const resetPasswordInput = {
  params: z.strictObject({ userId: stringParam }),
  body: z.strictObject({ newPassword: z.string().optional() }),
} satisfies RequestSchemas;

export const createUserCompanyRoleInput = { body: insertUserCompanyRoleSchema.strict() } satisfies RequestSchemas;

export const updateUserCompanyRoleInput = {
  params: stringIdParams,
  body: insertUserCompanyRoleSchema.partial().strict(),
} satisfies RequestSchemas;

export const deleteUserCompanyRoleInput = { params: stringIdParams, body: emptyBody } satisfies RequestSchemas;
