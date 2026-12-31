import { pool } from "../../server/db";
import { loadCompanyRules } from "../../server/services/company-rules/loadCompanyRules";
import { addSampleCompany } from "./sampleRecords";

try {
  await loadCompanyRules();
  console.log(`Sample company ${await addSampleCompany()} created.`);
} finally {
  await pool.end();
}
