// Run with tsx from the deployed ERP revision. No HTTP endpoint or connector capability.
import { runInCompanyPostingScope } from "../server/services/accounting/scheduledPostingScope";
import { runMaliBookedRent, PreviewRollback } from "../server/services/rental/maliBookedRent";
import { pool } from "../server/db";
import { loadCompanyRules } from "../server/services/company-rules/loadCompanyRules";

async function main() {
  await loadCompanyRules();
  const arg = process.argv.slice(2);
  if (arg.length !== 1 || !["--preview", "--install-reviewed-mali"].includes(arg[0])) {
    throw new Error("Specify --preview or --install-reviewed-mali");
  }
  const mode = arg[0] === "--preview" ? "preview" : "install";
  try {
    const count = await runInCompanyPostingScope(9, () => runMaliBookedRent(mode), "mali-original-rent");
    console.log({ installed: true, recognized: count });
  } catch (error) {
    if (!(error instanceof PreviewRollback) || mode !== "preview") throw error;
    console.log({ rolledBack: true, recognized: error.recognized });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => pool.end());
