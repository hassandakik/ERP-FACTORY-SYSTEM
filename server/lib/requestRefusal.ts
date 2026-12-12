/**
 * A request refused with an exact HTTP status and JSON body, thrown by a validation
 * or guard function instead of writing to `res` and returning a `{ done, value }`
 * sentinel (audit item 4.2). The route's catch sends it unchanged with
 * sendRequestRefusal, so the wire response stays what the old step wrote.
 *
 * Prefer HttpError (server/lib/httpError.ts) in new code; this class exists for
 * refusals whose body is not `{ message, code?, params? }` or that must not pass
 * through a route's generic error mapping.
 */
export class RequestRefusal extends Error {
  constructor(
    public readonly status: number,
    public readonly body: Record<string, unknown>
  ) {
    super(typeof body.message === "string" ? body.message : `Request refused (${status})`);
    this.name = "RequestRefusal";
  }
}

/** Send a RequestRefusal; returns false (and sends nothing) for any other error. */
export function sendRequestRefusal(
  response: { status: (code: number) => { json: (body: unknown) => unknown } },
  error: unknown
): boolean {
  if (!(error instanceof RequestRefusal)) return false;
  response.status(error.status).json(error.body);
  return true;
}
