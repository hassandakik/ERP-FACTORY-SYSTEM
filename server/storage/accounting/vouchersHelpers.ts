// Extracted from ./vouchers.ts
import { higherPriorityTargetsAbsent } from "../../services/accounting/balances/partyLineRules";

/**
 * The balance engine's line ownership for the bank, fixed-asset and employee
 * statements (wave 18 C): `ownedOnly` lists exactly the lines the engine counts on the target,
 * so a line naming a ledger account and a bank is the ledger's only and the
 * statement foots to the engine's opening and closing.
 */
export const BANK_OWNED_LINE = higherPriorityTargetsAbsent("ve", "bank_account_id");
export const FIXED_ASSET_OWNED_LINE = higherPriorityTargetsAbsent("ve", "fixed_asset_id");
export const EMPLOYEE_OWNED_LINE = higherPriorityTargetsAbsent("ve", "employee_id");

/**
 * The supplier's own lines, on the balance engine's attribution (wave 13): a
 * supplier-tagged line on a ledger account, bank or fixed asset belongs to
 * that account, so an account statement (`ownedOnly`) never lists a line the
 * account also counts. Without it every supplier-tagged line is returned: the
 * unified supplier ledger and the supplier-partner reconciliation read
 * supplier-tagged payable evidence on the SP payable accounts by design.
 */
export const SUPPLIER_OWNED_LINE = higherPriorityTargetsAbsent("ve", "supplier_id");
