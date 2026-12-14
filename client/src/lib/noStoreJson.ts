/**
 * Reads live JSON that must never come from the HTTP cache (presence and
 * balance summaries polled by visible tabs). The caller supplies the error text.
 */
export async function fetchNoStoreJson<TResponse>(
  url: string,
  options: { signal?: AbortSignal; errorMessage: string }
): Promise<TResponse> {
  const response = await fetch(url, { credentials: "include", cache: "no-store", signal: options.signal });
  if (!response.ok) throw new Error(options.errorMessage);
  return response.json() as Promise<TResponse>;
}
