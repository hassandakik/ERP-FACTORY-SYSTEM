import { plusMoney, minusMoney } from "../../lib/money";
import type { NetPositionAccount } from "../../netPositionHelperModel";

const stockOtwCode = "STOCK_OTW";
const stockOtwCategory = "Stock OTW";

function isTransitLedger(account: NetPositionAccount): boolean {
  const code = account.code.trim().toUpperCase();
  return (
    account.id != null && !account.partyKind && (code === "GOODS_IN_TRANSIT" || /^(?:PCT|IC)-GIT-[1-9]\d*$/.test(code))
  );
}

/**
 * Present the two already-recognized transit sources as one asset. The OTW reader
 * excludes the physical copy of linked imports from computed values; their
 * destination journals already carry the cost. This never adds to asset totals.
 */
export function groupErpNetPositionTransit(
  companyType: string | null | undefined,
  assets: NetPositionAccount[],
  categoryTotals?: Record<string, number>
): void {
  if (companyType !== "erp" && companyType !== "properties") return;
  if (!assets.some(isTransitLedger)) return;

  const kept: NetPositionAccount[] = [];
  let total = 0;
  for (const account of assets) {
    if (account.code === stockOtwCode && account.id == null && !account.partyKind) {
      total = plusMoney(total, account.value);
    } else if (isTransitLedger(account)) {
      total = plusMoney(total, account.value);
      if (categoryTotals && account.category !== stockOtwCategory) {
        const from = `asset_${account.category}`;
        const to = `asset_${stockOtwCategory}`;
        categoryTotals[from] = minusMoney(categoryTotals[from] ?? 0, account.value);
        categoryTotals[to] = plusMoney(categoryTotals[to] ?? 0, account.value);
      }
    } else {
      kept.push(account);
    }
  }
  kept.push({ name: "Stock On The Way", code: stockOtwCode, value: total, category: stockOtwCategory });
  assets.splice(0, assets.length, ...kept);
}
