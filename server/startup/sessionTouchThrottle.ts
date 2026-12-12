/**
 * Touch each stored session at most once per interval.
 *
 * With `rolling: true`, express-session calls store.touch() after every
 * response whose session was not modified, and connect-pg-simple turns that
 * into an UPDATE of the session row: one write per request. Only the row's
 * `expire` column moves (24 h ahead), so refreshing it once a minute keeps the
 * same idle semantics to within a minute. The application idle and absolute
 * limits (sessionSecurityPolicy.ts, enforced through `lastSeenAt`) are not
 * affected: they never read `expire`.
 *
 * A full save (store.set) also refreshes `expire`, so it counts as a touch.
 * The record is per process; another instance touches at most once per
 * interval as well.
 */
export const SESSION_TOUCH_INTERVAL_MS = 60_000;
const MAX_TRACKED_SESSIONS = 50_000;

type Callback = (error?: unknown) => void;

interface TouchableStore {
  touch?: (sid: string, session: never, callback?: Callback) => void;
  set: (sid: string, session: never, callback?: Callback) => void;
  destroy: (sid: string, callback?: Callback) => void;
}

export function throttleSessionTouch(
  store: TouchableStore,
  options: { intervalMs?: number; now?: () => number } = {}
): void {
  const intervalMs = options.intervalMs ?? SESSION_TOUCH_INTERVAL_MS;
  const now = options.now ?? Date.now;
  const lastWrite = new Map<string, number>();

  const remember = (sid: string) => {
    if (lastWrite.size >= MAX_TRACKED_SESSIONS) {
      const cutoff = now() - intervalMs;
      for (const [key, at] of lastWrite) if (at <= cutoff) lastWrite.delete(key);
      if (lastWrite.size >= MAX_TRACKED_SESSIONS) lastWrite.clear();
    }
    lastWrite.set(sid, now());
  };

  const touch = store.touch?.bind(store);
  if (touch) {
    store.touch = (sid, session, callback) => {
      const previous = lastWrite.get(sid);
      if (previous !== undefined && now() - previous < intervalMs) {
        callback?.();
        return;
      }
      remember(sid);
      touch(sid, session, (error) => {
        if (error) lastWrite.delete(sid);
        callback?.(error);
      });
    };
  }

  const set = store.set.bind(store);
  store.set = (sid, session, callback) => {
    set(sid, session, (error) => {
      if (!error) remember(sid);
      callback?.(error);
    });
  };

  const destroy = store.destroy.bind(store);
  store.destroy = (sid, callback) => {
    lastWrite.delete(sid);
    destroy(sid, callback);
  };
}
