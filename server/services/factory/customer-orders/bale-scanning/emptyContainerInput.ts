import { emptyBody, emptyQuery, idParams, type RequestSchemas } from "../../../../lib/validateRequest";

export const emptyContainerInput = { params: idParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export class DispatchReconciliationRefusal extends Error {
  constructor(
    readonly statusCode: number,
    message: string
  ) {
    super(message);
  }
}
