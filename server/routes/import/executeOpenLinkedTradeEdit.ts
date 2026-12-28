import { z } from "zod";
import { appendLinkedTradeArticle } from "../../services/intercompany/appendLinkedTradeArticle";
import { companyBusinessDate } from "../../services/accounting/companyBusinessDate";
import {
  assertTradeAccess,
  editLinkedTrade,
  withTradeScope,
  type EditIdentity,
} from "../../services/intercompany/tradeSync";
import { additionEdit, edit } from "./intercompany-linked-edits-helpers";

export async function executeOpenLinkedTradeEdit(
  tradeId: number,
  submitted: (Omit<z.infer<typeof edit>, "postingDate"> & { postingDate?: string }) | z.infer<typeof additionEdit>,
  actor: EditIdentity
) {
  const trade = await assertTradeAccess(tradeId, actor);
  const postingDate =
    submitted.postingDate ??
    (await withTradeScope(actor, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
      companyBusinessDate(trade.sourceCompanyId)
    ));
  return "addition" in submitted
    ? appendLinkedTradeArticle({ ...submitted, tradeId, postingDate }, actor)
    : editLinkedTrade({ ...submitted, tradeId, postingDate }, actor);
}
