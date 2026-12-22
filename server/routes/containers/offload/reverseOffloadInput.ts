import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";

// The handler parses the id with parseId and answers its own 400.
export const reverseOffloadInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
