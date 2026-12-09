/**
 * Where the Factory daybook reader takes its rows from (audit item 4.6,
 * docs/engineering/ledger-derived-daybook.md).
 *
 *   ledger  (default)  factory_daybook_entries_ledger (migration 0068): the
 *                      families derived from the ledger (Factory POS sales)
 *                      come from their vouchers; every other family still
 *                      from its stored rows.
 *   stored             factory_daybook_entries as written by the old writers.
 *
 * The default is the ledger because the reconciliation on seeded data is
 * exact (tests/factory-ledger-derived-daybook.database.test.ts). Before
 * relying on it for a database, run scripts/reconcile-ledger-derived-daybook.mjs
 * there; set FACTORY_DAYBOOK_SOURCE=stored to go back without a deploy of code.
 * The old writes are kept, so switching back loses nothing.
 */
export const FACTORY_DAYBOOK_SOURCE_ENV = "FACTORY_DAYBOOK_SOURCE";

export type FactoryDaybookSource = "ledger" | "stored";

export function factoryDaybookSource(env: NodeJS.ProcessEnv = process.env): FactoryDaybookSource {
  return env[FACTORY_DAYBOOK_SOURCE_ENV]?.trim().toLowerCase() === "stored" ? "stored" : "ledger";
}

/** The relation the daybook SQL reads its entry rows from (a fixed identifier, never user input). */
export function factoryDaybookEntriesRelation(source: FactoryDaybookSource = factoryDaybookSource()): string {
  return source === "stored" ? "factory_daybook_entries" : "factory_daybook_entries_ledger";
}
