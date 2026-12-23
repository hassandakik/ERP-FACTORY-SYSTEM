import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import { isNewerBuildSeen } from "./newerBuild";

type ModuleFactory<T> = () => Promise<{ default: T }>;

const DEFAULT_ATTEMPTS = 3;
const BASE_DELAY_MS = 300;
const IMPORT_TIMEOUT_MS = 15_000;

/** Prevent an unresolved dynamic import from leaving a route suspended forever. */
function importWithTimeout<T>(factory: ModuleFactory<T>): Promise<{ default: T }> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Page module loading timed out")), IMPORT_TIMEOUT_MS);
    try {
      factory().then(
        (module) => {
          clearTimeout(timeout);
          resolve(module);
        },
        (error) => {
          clearTimeout(timeout);
          reject(error);
        }
      );
    } catch (error) {
      clearTimeout(timeout);
      reject(error);
    }
  });
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function importWithRetry<T>(
  factory: ModuleFactory<T>,
  attempts: number = DEFAULT_ATTEMPTS
): Promise<{ default: T }> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await importWithTimeout(factory);
    } catch (error) {
      lastError = error;
      // The deploy that replaced this build also removed its files: go straight to the reload.
      if (isNewerBuildSeen()) break;
      if (attempt < attempts) await wait(BASE_DELAY_MS * attempt);
    }
  }

  throw lastError;
}

/**
 * React.lazy that retries the dynamic import before giving up.
 *
 * A page chunk that fails to arrive — a dropped connection, a request the
 * browser cancelled, a slow proxy — rejects with "Failed to fetch dynamically
 * imported module". main.tsx treats that as a stale-asset build and recovers by
 * reloading the whole page, which is right after a deploy and far too heavy for
 * a blip: the user loses their place for a chunk that would have arrived on a
 * second try.
 *
 * Retrying first keeps a transient failure invisible — the chunk simply loads a
 * moment later. A chunk that is genuinely gone still exhausts its attempts and
 * still reaches the recovery path, at once when a newer build is already known.
 */
type LoadableComponent = ComponentType<Record<string, unknown>>;

type LazyResult<T> = T extends ComponentType<infer Props> ? LazyExoticComponent<ComponentType<Props>> : never;

/**
 * The public signature keeps each page's own props type; the implementation
 * hands React.lazy the module unchanged, exactly as the dynamic import produced it.
 */
export function lazyRetry<T>(factory: ModuleFactory<T>, attempts?: number): LazyResult<T>;
export function lazyRetry(
  factory: ModuleFactory<LoadableComponent>,
  attempts: number = DEFAULT_ATTEMPTS
): LazyExoticComponent<LoadableComponent> {
  return lazy(async () => importWithRetry(factory, attempts));
}
