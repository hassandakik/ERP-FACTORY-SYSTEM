// Environment for build-time and tooling subprocesses that must not be able to
// reach a database. Render exposes the service's production DATABASE_URL to the
// build, and the shared Vitest setup files connect to whatever database the
// environment names, so a build gate inherits production access unless the
// connection settings are removed first.
const DATABASE_SETTING = /^(?:PG[A-Z]+|.*DATABASE_URL)$/;

export function databaseFreeEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !DATABASE_SETTING.test(name)));
}
