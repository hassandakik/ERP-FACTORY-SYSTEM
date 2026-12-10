const DEFAULT_POOL_MAX = 10;
const DEFAULT_POOL_MIN = 2;
const DEFAULT_CONNECTION_TIMEOUT_MS = 8_000;
const DEFAULT_IDLE_TIMEOUT_MS = 120_000;
const DEFAULT_STATEMENT_TIMEOUT_MS = 30_000;
const DEFAULT_SLOW_QUERY_MS = 500;
// A statement waiting this long for a row or table lock fails instead of
// holding its pooled connection until statement_timeout. 0 disables it.
const DEFAULT_LOCK_TIMEOUT_MS = 15_000;
// A connection left idle inside an open transaction (holding its locks) is
// closed by the server after this long. 0 disables it.
const DEFAULT_IDLE_IN_TRANSACTION_TIMEOUT_MS = 60_000;

function readBoundedInteger(
  value: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  if (value == null || value.trim() === "") return fallback;

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    return fallback;
  }

  return parsed;
}

export interface DatabaseRuntimeConfig {
  poolMax: number;
  poolMin: number;
  connectionTimeoutMillis: number;
  idleTimeoutMillis: number;
  statementTimeoutMillis: number;
  slowQueryThresholdMillis: number;
  lockTimeoutMillis: number;
  idleInTransactionTimeoutMillis: number;
}

export function readDatabaseRuntimeConfig(
  env: NodeJS.ProcessEnv = process.env,
): DatabaseRuntimeConfig {
  const poolMax = readBoundedInteger(env.PG_POOL_MAX, DEFAULT_POOL_MAX, 1, 100);
  const requestedPoolMin = readBoundedInteger(env.PG_POOL_MIN, DEFAULT_POOL_MIN, 0, 20);

  return {
    poolMax,
    poolMin: Math.min(requestedPoolMin, poolMax),
    connectionTimeoutMillis: readBoundedInteger(
      env.PG_CONNECTION_TIMEOUT_MS,
      DEFAULT_CONNECTION_TIMEOUT_MS,
      1_000,
      60_000,
    ),
    idleTimeoutMillis: readBoundedInteger(
      env.PG_IDLE_TIMEOUT_MS,
      DEFAULT_IDLE_TIMEOUT_MS,
      10_000,
      600_000,
    ),
    statementTimeoutMillis: readBoundedInteger(
      env.PG_STATEMENT_TIMEOUT_MS,
      DEFAULT_STATEMENT_TIMEOUT_MS,
      1_000,
      120_000,
    ),
    // SLOW_QUERY_MS names the threshold; PG_SLOW_QUERY_MS is the older spelling.
    slowQueryThresholdMillis: readBoundedInteger(
      env.SLOW_QUERY_MS ?? env.PG_SLOW_QUERY_MS,
      DEFAULT_SLOW_QUERY_MS,
      100,
      60_000,
    ),
    lockTimeoutMillis: readBoundedInteger(env.PG_LOCK_TIMEOUT_MS, DEFAULT_LOCK_TIMEOUT_MS, 0, 120_000),
    idleInTransactionTimeoutMillis: readBoundedInteger(
      env.PG_IDLE_IN_TRANSACTION_TIMEOUT_MS,
      DEFAULT_IDLE_IN_TRANSACTION_TIMEOUT_MS,
      0,
      3_600_000,
    ),
  };
}

/**
 * Session settings every pooled connection starts with, as the libpq
 * `options` startup parameter. Code that needs longer waits (maintenance,
 * migrations) still overrides them with SET LOCAL inside its transaction.
 */
export function buildPoolConnectionOptions(
  config: Pick<
    DatabaseRuntimeConfig,
    "statementTimeoutMillis" | "lockTimeoutMillis" | "idleInTransactionTimeoutMillis"
  >,
): string {
  return [
    `-c statement_timeout=${config.statementTimeoutMillis}`,
    `-c lock_timeout=${config.lockTimeoutMillis}`,
    `-c idle_in_transaction_session_timeout=${config.idleInTransactionTimeoutMillis}`,
  ].join(" ");
}
