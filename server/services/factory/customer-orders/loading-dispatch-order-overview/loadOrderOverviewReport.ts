import { db } from "../../../../db";
import { sql } from "drizzle-orm";
import { loadFactoryDispatchOrderOverviewTx } from "./loadingDispatchOrderOverviewData";
import { OverviewError } from "./loadingDispatchOrderOverviewError";
import { loadDispatchOrderHistoryPageTx } from "./loadingDispatchOrderHistoryData";

export function loadOrderOverviewReport(s: { companyId: number; orderId: number }) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
    const overview = await loadFactoryDispatchOrderOverviewTx(tx, s.companyId, s.orderId);
    if (!overview) throw new OverviewError(404, "FACTORY_ORDER_NOT_FOUND", "Loading order not found");
    const history = [];
    let cursor: string | null = null;
    let hasMore = false;
    // Cap Excel audit at 1,000 events to prevent large memory exports.
    // The in-app activity timeline remains unlimited and cursor-paginated.
    for (let page = 0; page < 10; page++) {
      const result = await loadDispatchOrderHistoryPageTx(tx, {
        ...s,
        source: "ALL",
        cursor,
        limit: 100,
      });
      history.push(...result.entries);
      hasMore = result.hasMore;
      cursor = result.nextCursor;
      if (!hasMore || !cursor) break;
    }
    return { overview, history, hasMore };
  });
}
