import { refreshListsAndWait } from "@/lib/refreshGroups";
// Both companies can have cached views of the same purchase and its accounting.
const affected =
  /^\/api\/(purchase-orders|containers|offloads|tracking|intercompany-container-trading|suppliers|supplier-balances|ledger-accounts|ledger|accounts|account-statement|vouchers|daybook|inventory|stock|stock-items|stats|reports)(\/|\?|$)/;

export function invalidateLinkedTradeQueries() {
  return refreshListsAndWait([
    {
      predicate: ({ queryKey }) => typeof queryKey[0] === "string" && affected.test(queryKey[0]),
    },
  ]);
}
