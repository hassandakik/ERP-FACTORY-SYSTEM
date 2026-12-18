/**
 * The client request pipeline. Every typed API call goes through these
 * functions, which add nothing of their own beyond URL building and JSON
 * parsing: reads use the default query function's GET (session cookie, app
 * date header, company read-scope check, timeout), writes use apiRequest
 * (session cookie, CSRF token with one retry on mismatch, company mutation
 * headers, Create Only guard, offline capture). Both raise the same error
 * shape: an Error with the server's message, `status`, `code` and the
 * structured fields the server sends (see throwIfResNotOk).
 *
 * A component that reads with React Query keeps using the endpoint path as its
 * query key (`useQuery({ queryKey: [API.locations.list.path] })`); the default
 * query function then reads through the same pipeline.
 */
import { apiRequest } from "@/lib/queryClientApiRequest";
import { readApiJson } from "@/lib/queryClientGetQueryFn";
import type { ClientErrorLike } from "@/lib/clientError";

import type { ApiEndpoint, ApiResponse } from "./endpoints";

export type ApiQuery = Record<string, string | number | boolean | null | undefined>;

/** The error every pipeline call rejects with when the server answers non-2xx. */
export type ApiError = Error & ClientErrorLike & { status?: number };

export type ApiWriteMethod = "POST" | "PUT" | "PATCH" | "DELETE";

/** `path` with `query` appended; null, undefined and empty-string values are left out. */
export function apiUrl(path: string, query?: ApiQuery): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === "") continue;
    params.append(key, String(value));
  }
  const search = params.toString();
  if (!search) return path;
  return `${path}${path.includes("?") ? "&" : "?"}${search}`;
}

/** True for an error raised by the pipeline for a non-2xx response. */
export function isApiError(error: unknown): error is ApiError & { status: number } {
  return error instanceof Error && typeof (error as ApiError).status === "number";
}

/** Options for a pipeline GET; `cache: "no-store"` bypasses the browser HTTP cache for complete reads. */
export interface ApiGetOptions {
  query?: ApiQuery;
  signal?: AbortSignal;
  cache?: RequestCache;
  /** Extra request headers a route reads (the pipeline's own headers always win). */
  headers?: Record<string, string>;
}

/** GET a JSON API path through the pipeline. */
export async function apiGet<T>(path: string, options: ApiGetOptions = {}): Promise<T> {
  return (await readApiJson(apiUrl(path, options.query), {
    signal: options.signal,
    on401: "throw",
    cache: options.cache,
    headers: options.headers,
  })) as T;
}

/** GET a registered endpoint; the result has the endpoint's declared response type. */
export function apiGetEndpoint<TEndpoint extends ApiEndpoint>(
  endpoint: TEndpoint,
  options: ApiGetOptions = {}
): Promise<ApiResponse<TEndpoint>> {
  return apiGet<ApiResponse<TEndpoint>>(endpoint.path, options);
}

/** Send a write through the pipeline and parse the JSON answer (undefined for an empty body). */
export async function apiSend<T = unknown>(
  method: ApiWriteMethod,
  path: string,
  body?: unknown,
  options: { query?: ApiQuery } = {}
): Promise<T> {
  const response = await apiRequest(method, apiUrl(path, options.query), body);
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/**
 * GET a complete read through the pipeline, bypassing the browser HTTP cache.
 * A non-2xx answer rejects with an ApiError whose message is `failure` (a
 * message, or one chosen from the response status) and whose `status` is the
 * response's; aborts and network errors reject unchanged.
 */
export async function apiGetFresh<T = unknown>(
  path: string,
  failure: string | ((status: number) => string),
  options: Omit<ApiGetOptions, "cache"> = {}
): Promise<T> {
  try {
    return await apiGet<T>(path, { ...options, cache: "no-store" });
  } catch (error) {
    if (!isApiError(error)) throw error;
    // Keep the status so callers can tell an authorization refusal from an outage.
    throw Object.assign(new Error(typeof failure === "string" ? failure : failure(error.status)), {
      status: error.status,
    });
  }
}
