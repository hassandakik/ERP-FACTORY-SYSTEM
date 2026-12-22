// Shared test setup deletes rows between test cases. That is only acceptable on
// a throwaway database, so cleanup runs only when the configured database is on
// this machine (CI service containers, local PostgreSQL, the Replit dev
// database) and never inside a Render build or a production process.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1", "helium"]);

function isLocalHost(host) {
  return LOCAL_HOSTS.has(host) || host.startsWith("/");
}

export function targetsDisposableTestDatabase(env = process.env) {
  if (env.RENDER || env.NODE_ENV === "production") return false;
  if (env.DATABASE_URL) {
    try {
      return isLocalHost(new URL(env.DATABASE_URL).hostname);
    } catch {
      return false;
    }
  }
  return Boolean(env.PGHOST) && isLocalHost(env.PGHOST);
}
