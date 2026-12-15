import type { QueryClient } from "@tanstack/react-query";

type Listener = (method: string, path: string) => void;
const listeners = new WeakMap<QueryClient, Set<Listener>>();

export function onWorkspaceWrite(client: QueryClient, listener: Listener) {
  const current = listeners.get(client) ?? new Set<Listener>();
  listeners.set(client, current);
  current.add(listener);
  return () => current.delete(listener);
}

// Called after the original company write fence passes. Never retain a
// request body, consume a response stream, or wait for a WebSocket echo.
export function notifyWorkspaceWrite(client: QueryClient, method: string, path: string, response: Response) {
  const current = listeners.get(client);
  if (!current?.size || !response.ok || response.status === 202) return;
  for (const listener of current) listener(method, path);
}
