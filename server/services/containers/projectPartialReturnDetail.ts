import type { Container } from "@shared/schema";
import type { storage } from "../../storage";
import type { LinkedContainerTrade } from "./containerDetailReads";
import { readLinkedPartialReturn } from "../intercompany/linkedReceiptPartialReturnEvidence";
import { toMoney } from "../../lib/money";
import { db } from "../../db";

type Input = {
  container: Container;
  pos: Awaited<ReturnType<typeof storage.getPurchaseOrdersByContainerForCompany>>;
  allLineItems: Awaited<ReturnType<typeof storage.getLineItemsByPO>>[];
  charges: Awaited<ReturnType<typeof storage.getChargesByContainer>>;
  trade: LinkedContainerTrade | undefined;
  destinationView: boolean;
};
export async function projectPartialReturnDetail(input: Input) {
  const { container, pos, allLineItems, charges, trade, destinationView } = input;
  const partial = trade ? await readLinkedPartialReturn(db, trade.id) : null;
  if (!partial)
    return { pos: pos.map((po, index) => ({ ...po, items: allLineItems[index] })), charges, containerFields: {} };
  const returned = new Map(
    partial.rows.map((row) => [destinationView ? row.destinationLineId : row.sourceLineId, row])
  );
  return {
    pos: pos.map((po, index) => ({
      ...po,
      itemsTotal: toMoney(po.itemsTotal).minus(partial.goodsCredit).toFixed(2),
      documentCharges: partial.documentCharges,
      items: allLineItems[index].flatMap((line) => {
        const row = returned.get(line.id);
        if (!row) return [line];
        const quantity = toMoney(line.quantity).minus(row.quantity);
        return quantity.isZero()
          ? []
          : [
              {
                ...line,
                quantity: quantity.toFixed(3),
                lineTotal: toMoney(line.lineTotal).minus(row.goodsCredit).toFixed(2),
              },
            ];
      }),
    })),
    charges: charges.map((charge) =>
      charge.chargeType === "Document Charges" ? { ...charge, amount: partial.documentCharges } : charge
    ),
    containerFields: {
      itemsTotal: toMoney(container.itemsTotal).minus(partial.goodsCredit).toFixed(2),
      chargesTotal: toMoney(container.chargesTotal).minus(partial.documentCredit).toFixed(2),
      grandTotal: partial.netLandedCost,
    },
  };
}
