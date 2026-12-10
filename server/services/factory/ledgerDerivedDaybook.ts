/**
 * Where the Factory daybook reader takes its rows from (audit item 4.6,
 * docs/engineering/ledger-derived-daybook.md).
 *
 *   ledger             factory_daybook_entries_ledger (migration 0073): the
 *                      families derived from the ledger (Factory POS sales)
 *                      come from their vouchers; every other family still
 *                      from its stored rows.
 *   stored  (default)  factory_daybook_entries as written by the old writers.
 *
 * The default stays the stored rows until scripts/reconcile-ledger-derived-daybook.mjs
 * reports no differences on the production database (it is exact on seeded data,
 * tests/factory-ledger-derived-daybook.database.test.ts); then set
 * FACTORY_DAYBOOK_SOURCE=ledger. The old writes are kept, so either way loses nothing.
 */
export const FACTORY_DAYBOOK_SOURCE_ENV = "FACTORY_DAYBOOK_SOURCE";

export type FactoryDaybookSource = "ledger" | "stored";

export function factoryDaybookSource(env: NodeJS.ProcessEnv = process.env): FactoryDaybookSource {
  return env[FACTORY_DAYBOOK_SOURCE_ENV]?.trim().toLowerCase() === "ledger" ? "ledger" : "stored";
}

/** The relation the daybook SQL reads its entry rows from (a fixed identifier, never user input). */
export function factoryDaybookEntriesRelation(source: FactoryDaybookSource = factoryDaybookSource()): string {
  return source === "stored" ? "factory_daybook_entries" : "factory_daybook_entries_ledger";
}
