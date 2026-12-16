/** Direct production transfer is available only on the configured primary
 * production database. Authentication and transaction-scoped Developer
 * authority are checked by the caller. No approval manifest is required.
 */
export type ProductionDatabaseIdentity = {
  db: string;
  cluster: string;
  primary: boolean;
  rlsRole: boolean;
};

export function productionOtwTarget(env = process.env) {
  if (env.NODE_ENV !== "production" || env.PROPERTIES_TEST_CUTOVER_ENABLE) return null;
  try {
    const url = new URL(env.DATABASE_URL ?? "");
    const database = decodeURIComponent(url.pathname.slice(1));
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      !url.hostname ||
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      !database ||
      /copy|test|demo|rehearsal/i.test(database)
    )
      return null;
    return {
      database,
      releaseCommit:
        env.RENDER_GIT_COMMIT !== undefined && /^[0-9a-f]{40}$/.test(env.RENDER_GIT_COMMIT)
          ? env.RENDER_GIT_COMMIT
          : null,
    };
  } catch {
    return null;
  }
}

export function productionOtwDatabase(identity: ProductionDatabaseIdentity | undefined, env = process.env) {
  const target = productionOtwTarget(env);
  if (
    !target ||
    !identity ||
    identity.db !== target.database ||
    !identity.primary ||
    !identity.rlsRole ||
    !/^\d{1,20}$/.test(identity.cluster)
  )
    return null;
  return { ...target, systemIdentifier: identity.cluster };
}
