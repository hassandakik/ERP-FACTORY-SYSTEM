import { db } from "../../../db";
import { sql } from "drizzle-orm";
import { ledgerPostingLeafCondition } from "../../accounting/postableLedgerAccountPolicy";
import type { FxAgentWalletSnapshot } from "../fxAgentWalletDb";

interface LoadFxAgentWalletListInput {
  cid: number;
  asOf: string;
  currentRate: string | null;
  snapshots: FxAgentWalletSnapshot[];
}

export async function loadFxAgentWalletList({ cid, asOf, currentRate, snapshots }: LoadFxAgentWalletListInput) {
  const accounts = await db.execute(sql`
        SELECT id, name, code, account_type AS "accountType" FROM ledger_accounts
        WHERE company_id = ${cid} AND deleted_at IS NULL AND active = true
        AND account_type NOT IN ('Income','Indirect Income','Expense','Indirect Expense','Direct Expense','Equity','Profit','Cash','Bank')
        AND ${ledgerPostingLeafCondition(cid)}
        ORDER BY name LIMIT 1200`);
  const supplierChoices = await db.execute(sql`
        SELECT id, name FROM factory_suppliers
        WHERE company_id = ${cid} AND is_active = true ORDER BY name LIMIT 1200`);
  return {
    setupRequired: false,
    asOf,
    currentRate,
    wallets: snapshots,
    candidates: accounts.rows,
    factorySuppliers: supplierChoices.rows,
  };
}
