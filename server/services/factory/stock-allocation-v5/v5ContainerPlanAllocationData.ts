import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";

export const releaseAllocationInput = {
  params: z.strictObject({ planId: stringParam, containerId: stringParam, customerId: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;
