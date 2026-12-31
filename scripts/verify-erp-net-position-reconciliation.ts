/**
 * Read-only ERP Net Position reconciliation for one company.
 *
 * Runs the same server pipeline as the Net Position screen, Excel and
 * WhatsApp reports (readCanonicalErpNetPosition) and the same operating
 * bridge as the reconciliation screens, then prints every explained item and
 * the remaining unexplained movement. It never writes: the session is opened
 * with default_transaction_read_only=on, so any write attempt fails.
 *
 * Use it against a restored copy of production or an authorized read-only
 * production session:
 *   DATABASE_URL=... node --import tsx scripts/verify-erp-net-position-reconciliation.ts --company 1 --date 2026-12-08
 *   ... --company 1 --from 2026-12-08 --date 2026-12-08   (one day: closing minus preceding-day opening)
 *   add --json to print machine-readable output.
 */
import process from "node:process";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf("--" + name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

async function main() {
  const companyId = Number(arg("company"));
  const date = arg("date");
  const from = arg("from");
  if (!Number.isSafeInteger(companyId) || companyId <= 0 || !date || !DAY.test(date) || (from && (!DAY.test(from) || from > date))) {
    console.error("Usage: --company <id> --date YYYY-MM-DD [--from YYYY-MM-DD] [--json]");
    process.exit(2);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is required (a restored copy or an authorized read-only session).");
    process.exit(2);
  }

  const { runWithDatabaseMaintenanceScope } = await import("../server/services/security/databaseScopeRuntimeContext");
  const { readCanonicalErpNetPosition } = await import("../server/helpers/readCanonicalErpNetPosition");
  const { precedingPositionDay } = await import("../shared/netPositionPeriodMovement");
  const { calculateErpOperatingBridge, differenceErpReconciliation } = await import("../shared/erpNetPositionReconciliation");
  const { pool } = await import("../server/db");
  const { loadCompanyRules } = await import("../server/services/company-rules/loadCompanyRules");
  // Every pooled connection is made read-only before it serves a query:
  // the SET is queued on the new client ahead of any caller's statement.
  pool.on("connect", (client) => {
    void client.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY; SET default_transaction_read_only = on");
  });

  type Report = Awaited<ReturnType<typeof readCanonicalErpNetPosition>> & {
    incomeTotal: number;
    expensesTotal: number;
    erpReconciliation?: Parameters<typeof calculateErpOperatingBridge>[0];
  };
  const read = (asOf: string, opening: boolean) =>
    runWithDatabaseMaintenanceScope("read-only net position reconciliation", () =>
      readCanonicalErpNetPosition(companyId, asOf, true, opening)
    ) as Promise<Report>;

  try {
    const readOnly = await pool.query<{ transaction_read_only: string }>("SHOW transaction_read_only");
    if (readOnly.rows[0]?.transaction_read_only !== "on") throw new Error("Refusing to run: the session is not read-only.");
    await loadCompanyRules();
    const closing = await read(date, false);
    const opening = from ? await read(precedingPositionDay(from), true) : null;
    if (!closing.erpReconciliation || (opening && !opening.erpReconciliation)) throw new Error("Company is not an ERP company or reconciliation sources are unavailable.");
    const minus = (a: number, b: number) => Math.round((a - b) * 100) / 100;
    const sources = opening ? differenceErpReconciliation(closing.erpReconciliation, opening.erpReconciliation)! : closing.erpReconciliation;
    const totals = opening
      ? {
          incomeTotal: minus(closing.incomeTotal, opening.incomeTotal),
          expensesTotal: minus(closing.expensesTotal, opening.expensesTotal),
          netPosition: minus(closing.netPosition, opening.netPosition),
        }
      : { incomeTotal: closing.incomeTotal, expensesTotal: closing.expensesTotal, netPosition: closing.netPosition };
    const bridge = calculateErpOperatingBridge(sources, totals);
    const result = {
      companyId,
      period: opening ? { from, to: date, openingAsOf: precedingPositionDay(from!) } : { asOf: date },
      netPosition: totals.netPosition,
      closingNetPosition: closing.netPosition,
      openingNetPosition: opening?.netPosition ?? null,
      incomeTotal: totals.incomeTotal,
      expensesTotal: totals.expensesTotal,
      sources,
      bridge,
      unexplained: bridge.otherBalanceSheetMovements,
      accounts: {
        forUs: (opening ? null : closing.forUs.accounts) ?? undefined,
        onUs: (opening ? null : closing.onUs.accounts) ?? undefined,
      },
    };
    if (process.argv.includes("--json")) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`Company ${companyId} ${opening ? `${from} → ${date}` : `as of ${date}`}`);
      console.log(`Net Position${opening ? " change" : ""}: ${totals.netPosition.toFixed(2)}`);
      for (const [label, value] of Object.entries(bridge)) console.log(`  ${label}: ${Number(value).toFixed(2)}`);
      console.log(`Unexplained: ${bridge.otherBalanceSheetMovements.toFixed(2)}`);
    }
    process.exitCode = bridge.otherBalanceSheetMovements === 0 ? 0 : 1;
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
});
