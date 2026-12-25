/** The part of an Express response this reply writes to. It returns what `json` returns, so a route can `return` it. */
interface JsonReply<T> {
  status(code: number): { json(body: unknown): T };
}

/** Answers a request that needs a company when none is selected. */
export function sendNoCompanySelected<T>(response: JsonReply<T>): T {
  return response.status(400).json({ message: "No company selected" });
}
