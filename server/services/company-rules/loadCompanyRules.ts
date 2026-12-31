import type { CompanyRules } from "@shared/companyRules";
import { pool } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { setCompanyRuleLookup } from "./companyRuleRegistry";

const REFRESH_MS = 60_000;
const NO_RULES: CompanyRules = Object.freeze({});
let refreshTimer: NodeJS.Timeout | null = null;

/** Reads every company's special rules. A failure keeps the rules already loaded. */
export async function loadCompanyRules(source: Pick<typeof pool, "query"> = pool): Promise<void> {
  const { rows } = await source.query<{ id: number; rules: CompanyRules }>(
    "SELECT id, special_rules AS rules FROM companies"
  );
  const rules = new Map(rows.map((row) => [Number(row.id), row.rules]));
  setCompanyRuleLookup((companyId) => rules.get(companyId) ?? NO_RULES);
}

export async function refreshCompanyRules(): Promise<void> {
  try {
    await loadCompanyRules();
  } catch (error: unknown) {
    logger.warn("[CompanyRules] Refresh failed; keeping the rules already loaded", { error: getErrorMessage(error) });
  }
}

/** Loads the rules at startup, then follows changes that reach the database another way (a PC's local copy). */
export async function startCompanyRules(): Promise<void> {
  await loadCompanyRules();
  refreshTimer ??= setInterval(() => void refreshCompanyRules(), REFRESH_MS);
  refreshTimer.unref();
}
