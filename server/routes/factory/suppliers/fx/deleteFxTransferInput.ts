import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../../../lib/validateRequest";
export const deleteFxTransferInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
