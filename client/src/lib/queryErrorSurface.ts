// One app-wide surface for failed queries that no screen reports.
//
// About half of the client's `useQuery` calls read only `data`, so a failed
// lookup renders as an empty dropdown or "no records". This module turns those
// failures into one de-duplicated toast, while leaving alone every query that
// already shows its own error UI.
//
// A query is treated as handling its own error when any mounted observer has
// read an error-state field (`error`, `isError`, `status`, ...) from its
// `useQuery` result. React Query records those reads to decide which changes
// re-render a component; we mirror the same record. Opt out explicitly with
// `meta: { silent: true }` on the query.
import { QueryObserver, type Query } from "@tanstack/react-query";
import { isAbortError } from "./abortError";
import { shellText } from "@/i18n/catalog/shell";

const ERROR_STATE_PROPS: ReadonlySet<string> = new Set([
  "error",
  "isError",
  "status",
  "isLoadingError",
  "isRefetchError",
  "failureReason",
  "errorUpdatedAt",
  "errorUpdateCount",
]);

const observersReadingError = new WeakSet<object>();
let trackingInstalled = false;

/** Mirror React Query's tracked-property record so we know which observers render errors. */
export function installQueryErrorReadTracking(): void {
  if (trackingInstalled) return;
  const proto = QueryObserver.prototype as { trackProp?: (key: string) => void };
  const original = proto.trackProp;
  if (typeof original !== "function") return;
  trackingInstalled = true;
  proto.trackProp = function trackPropAndRecordErrorReads(this: object, key: string) {
    if (ERROR_STATE_PROPS.has(key)) observersReadingError.add(this);
    return original.call(this, key);
  };
}

export type AnyQuery = Pick<Query<unknown, unknown>, "meta" | "observers" | "state" | "queryHash"> &
  Partial<Pick<Query<unknown, unknown>, "isActive">>;

function queryHasLocalErrorUi(query: AnyQuery): boolean {
  return query.observers.some((observer) => {
    if (observersReadingError.has(observer)) return true;
    // An explicit notifyOnChangeProps list that names an error field counts too.
    const props = observer.options.notifyOnChangeProps;
    if (props === "all") return true;
    return Array.isArray(props) && props.some((key) => ERROR_STATE_PROPS.has(String(key)));
  });
}

function errorStatus(error: unknown): number | undefined {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : undefined;
}

function errorMessage(error: unknown): string {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" && message.trim() ? message.trim() : shellText("shell.requestFailed");
}

export interface QueryErrorNotice {
  title: string;
  description: string;
}

export interface QueryErrorSurfaceDeps {
  notify: (notice: QueryErrorNotice) => void;
  /** Delay before reporting, so components can render their own error UI first. */
  settleMs?: number;
  /** The same message is not repeated within this window. */
  dedupeMs?: number;
  now?: () => number;
  isOnline?: () => boolean;
  isSuppressed?: () => boolean;
  schedule?: (fn: () => void, ms: number) => unknown;
}

export interface QueryErrorSurface {
  report: (error: unknown, query: AnyQuery) => void;
}

/** True when this failure should never reach the global surface, whatever the screen does. */
export function isIgnoredQueryFailure(error: unknown, query: AnyQuery, online: boolean): boolean {
  if (!error || isAbortError(error)) return true;
  if (errorStatus(error) === 401) return true; // session expiry has its own flow
  if (query.meta?.silent === true) return true;
  // A background refetch that failed keeps the previous rows on screen.
  if (query.state.data !== undefined) return true;
  // Disabled observers stay mounted when a voucher panel closes. Their cached
  // errors are not active reads and must not be fetched by the banner.
  if (query.observers.length === 0 || query.isActive?.() === false) return true;
  // The connectivity banner already explains offline failures.
  if (!online) return true;
  return false;
}

/** A failed load the page shows nothing about. No permission (403) is not one: loading again cannot help. */
export function isUnreportedLoadFailure(query: AnyQuery): boolean {
  if (query.state.status !== "error" || errorStatus(query.state.error) === 403) return false;
  const online = typeof navigator === "undefined" || navigator.onLine !== false;
  return !isIgnoredQueryFailure(query.state.error, query, online) && !queryHasLocalErrorUi(query);
}

export function createQueryErrorSurface(deps: QueryErrorSurfaceDeps): QueryErrorSurface {
  const settleMs = deps.settleMs ?? 300;
  const dedupeMs = deps.dedupeMs ?? 15_000;
  const now = deps.now ?? (() => Date.now());
  const isOnline = deps.isOnline ?? (() => typeof navigator === "undefined" || navigator.onLine !== false);
  const schedule = deps.schedule ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const pending = new Map<string, { error: unknown; query: AnyQuery }>();
  const lastShown = new Map<string, number>();
  let flushScheduled = false;

  function flush() {
    flushScheduled = false;
    if (deps.isSuppressed?.()) {
      pending.clear();
      return;
    }
    const messages: string[] = [];
    for (const { error, query } of pending.values()) {
      // Recheck after components rendered: recovered, unmounted or handled locally.
      if (query.state.status !== "error" || query.state.error !== error) continue;
      if (isIgnoredQueryFailure(error, query, isOnline())) continue;
      if (queryHasLocalErrorUi(query)) continue;
      const message = errorMessage(error);
      const shownAt = lastShown.get(message);
      if (shownAt !== undefined && now() - shownAt < dedupeMs) continue;
      if (!messages.includes(message)) messages.push(message);
    }
    pending.clear();
    if (messages.length === 0) return;
    const at = now();
    for (const message of messages) lastShown.set(message, at);
    // One fixed title (translated by the interface translator); the messages
    // of up to three distinct failures go in the description.
    deps.notify({
      title: shellText("shell.someDataCouldNot"),
      description: messages.slice(0, 3).join(" · "),
    });
  }

  return {
    report(error, query) {
      if (isIgnoredQueryFailure(error, query, isOnline())) return;
      pending.set(query.queryHash, { error, query });
      if (flushScheduled) return;
      flushScheduled = true;
      schedule(flush, settleMs);
    },
  };
}
