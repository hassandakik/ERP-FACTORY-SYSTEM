// Extracted from ./messages.ts
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../lib/validateRequest";

// message and sessionId stay optional: the handler answers its own 400 without them.
export const sendMessageInput = {
  query: emptyQuery,
  body: z.strictObject({
    message: z.string().optional(),
    sessionId: z.string().optional(),
    pageContext: z
      .strictObject({
        currentRoute: z.string().optional(),
        entityType: z.string().optional(),
        entityId: z.number().optional(),
        entityName: z.string().optional(),
      })
      .nullable()
      .optional(),
    sessionReadFiles: z.array(z.string()).nullable().optional(),
  }),
} satisfies RequestSchemas;

export const deleteSessionInput = {
  params: z.strictObject({ sessionId: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
