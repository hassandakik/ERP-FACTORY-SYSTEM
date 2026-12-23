/** Lists the settings and target forms choose from. */
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { firstRow } from "../../lib/queryResult";
import { loadExpenseSuggestions } from "./expenseSetup";
import { authorizedDestinations } from "./planningData";

export interface IntelligenceOption {
  value: string;
  label: string;
}

type Lists = Record<"accounts" | "departments" | "destinations", IntelligenceOption[] | null>;

/** Expense accounts that raw material, labor or stock already cover must not be classified again, so the account type is shown. */
export async function loadSettingOptions(companyId: number, userId: string) {
  const row = firstRow<Lists>(
    await db.execute(sql`
      SELECT (SELECT json_agg(json_build_object('value', a.id::text, 'label', a.name || ' (' || a.kind || ')') ORDER BY a.name)
                FROM (SELECT la.id, la.name, COALESCE(la.sub_type, la.account_type) AS kind FROM ledger_accounts la
                       WHERE la.company_id = ${companyId} AND la.active AND la.deleted_at IS NULL
                         AND EXISTS (SELECT 1 FROM voucher_entries ve WHERE ve.ledger_account_id = la.id)
                         AND NOT EXISTS (SELECT 1 FROM customers c WHERE c.ledger_account_id = la.id)
                       ORDER BY la.name LIMIT 2000) a) AS accounts,
             (SELECT json_agg(json_build_object('value', d.name, 'label', d.name) ORDER BY d.name)
                FROM (SELECT DISTINCT BTRIM(department) AS name FROM factory_workers
                       WHERE company_id = ${companyId} AND BTRIM(COALESCE(department, '')) <> '' LIMIT 500) d) AS departments,
             (SELECT json_agg(json_build_object('value', p.name, 'label', p.name) ORDER BY p.name)
                FROM (SELECT DISTINCT BTRIM(destination) AS name FROM customer_destination_price_lists
                       WHERE company_id = ${companyId} AND BTRIM(destination) <> '' LIMIT 500) p) AS destinations`)
  );
  return {
    accounts: row?.accounts ?? [],
    departments: row?.departments ?? [],
    destinations: row?.destinations ?? [],
    companies: await authorizedDestinations(userId, companyId),
    expenses: await loadExpenseSuggestions(companyId),
  };
}

type TargetLists = Record<
  "item" | "category" | "grade" | "worker" | "machine" | "department" | "mix_batch",
  IntelligenceOption[] | null
>;

/** The keys are the ones the production report groups by, so a saved target always meets its line. */
export async function loadTargetOptions(companyId: number): Promise<TargetLists> {
  const list = (query: ReturnType<typeof sql>) =>
    sql`(SELECT json_agg(json_build_object('value', o.value, 'label', o.label) ORDER BY o.label) FROM (${query}) o)`;
  const row = firstRow<TargetLists>(
    await db.execute(sql`
      SELECT ${list(sql`SELECT DISTINCT ON (article_code) article_code AS value, name || ' (' || article_code || ')' AS label FROM factory_bale_products
               WHERE company_id = ${companyId} AND deleted_at IS NULL AND active AND BTRIM(COALESCE(article_code, '')) <> '' LIMIT 3000`)} AS item,
             ${list(sql`SELECT name AS value, name AS label FROM factory_categories WHERE company_id = ${companyId} GROUP BY name LIMIT 1000`)} AS category,
             ${list(sql`SELECT DISTINCT BTRIM(grade) AS value, BTRIM(grade) AS label FROM factory_bales
               WHERE company_id = ${companyId} AND deleted_at IS NULL AND BTRIM(COALESCE(grade, '')) <> '' LIMIT 500`)} AS grade,
             ${list(sql`SELECT id::text AS value, full_name AS label FROM factory_workers WHERE company_id = ${companyId} AND active LIMIT 2000`)} AS worker,
             ${list(sql`SELECT id::text AS value, name AS label FROM factory_pressing_machines WHERE company_id = ${companyId} LIMIT 500`)} AS machine,
             ${list(sql`SELECT DISTINCT BTRIM(department) AS value, BTRIM(department) AS label FROM factory_workers
               WHERE company_id = ${companyId} AND BTRIM(COALESCE(department, '')) <> '' LIMIT 500`)} AS department,
             ${list(sql`SELECT id::text AS value, COALESCE(NULLIF(batch_code, ''), NULLIF(name, ''), 'Batch ' || id) AS label FROM factory_mix_batches
               WHERE company_id = ${companyId} AND deleted_at IS NULL ORDER BY id DESC LIMIT 500`)} AS mix_batch`)
  );
  return row as TargetLists;
}
