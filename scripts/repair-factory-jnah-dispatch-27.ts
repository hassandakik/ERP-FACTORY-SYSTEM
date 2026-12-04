/** Exact-scope operator repair. No arguments performs a read-only preflight. */
import { pool } from "../server/db";
import { JNAH27_REPAIR_CONFIRMATION, runJnahDispatch27Repair } from "../server/services/factory/jnahDispatch27Repair";

async function main() {
  const args = process.argv.slice(2);
  const apply = args.length === 2 && args.includes("--apply") &&
    args.includes(`--confirm=${JNAH27_REPAIR_CONFIRMATION}`);
  if (!apply && args.length !== 0) {
    throw new Error("Use no arguments for preflight, or --apply with the exact reviewed confirmation");
  }
  console.log(JSON.stringify(await runJnahDispatch27Repair({
    apply, confirmation: apply ? JNAH27_REPAIR_CONFIRMATION : undefined,
  })));
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}).finally(() => pool.end());
