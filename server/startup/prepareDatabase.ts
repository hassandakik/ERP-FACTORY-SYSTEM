import { startCompanyRules } from "../services/company-rules/loadCompanyRules";
import { warmupDb } from "./warmupDb";

/** What every boot needs before any calculation: open connections and each company's special rules. */
export async function prepareDatabase() {
  await warmupDb();
  await startCompanyRules();
}
