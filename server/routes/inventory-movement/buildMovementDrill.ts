import { plusMoney, toMoney } from "../../lib/money";
import type { StockMovementTx } from "./_helpers";
import {
  movementCostDelta,
  net,
  stockCostRate,
  stockOutDisplayValue,
} from "../../services/inventory-movement/inventoryMovementSummaryData";

type Balance = { quantity: number; totalValue: number };

function openingRow(mStart: string, runQty: number, runValue: number) {
  if (runQty !== 0 || runValue !== 0) {
    return {
      date: mStart,
      particulars: "Opening Balance",
      vchType: "",
      voucherId: null,
      poId: null,
      inwardQty: 0,
      inwardRate: 0,
      inwardValue: 0,
      outwardQty: 0,
      outwardRate: 0,
      outwardValue: 0,
      closingQty: runQty,
      closingRate: stockCostRate(runQty, runValue),
      closingValue: runValue,
      isOpeningBalance: true,
      isPOS: false,
      posSellingRate: 0,
      posSellingValue: 0,
    };
  }
  return null;
}

function pricedClosingRow(movement: StockMovementTx, quantity: number, value: number, outwardValue: number) {
  return {
    ...movement,
    outwardValue,
    outwardRate: movement.outwardQty > 0 ? toMoney(outwardValue).div(movement.outwardQty).toNumber() : 0,
    closingQty: quantity,
    closingRate: stockCostRate(quantity, value),
    closingValue: value,
    isOpeningBalance: false,
  };
}

export function buildMovementDrill(openingBalance: Balance, mStart: string, monthMovements: StockMovementTx[]) {
  let runQty = openingBalance.quantity;
  let runValue = openingBalance.totalValue;
  const opening = openingRow(mStart, runQty, runValue);
  const transactions: Array<ReturnType<typeof pricedClosingRow>> = opening ? [opening] : [];
  let totInQty = 0,
    totInVal = 0,
    totOutQty = 0,
    totOutVal = 0,
    soldQty = 0,
    soldValue = 0;
  for (const movement of monthMovements) {
    runQty = net(runQty, movement.inwardQty, movement.outwardQty);
    runValue = plusMoney(runValue, movementCostDelta(movement));
    const outwardDisplay = stockOutDisplayValue(movement);
    totInQty = plusMoney(totInQty, movement.inwardQty);
    totInVal = plusMoney(totInVal, movement.inwardValue);
    totOutQty = plusMoney(totOutQty, movement.outwardQty);
    totOutVal = plusMoney(totOutVal, outwardDisplay);
    if (movement.saleValue !== undefined) {
      soldQty = plusMoney(soldQty, movement.outwardQty);
      soldValue = plusMoney(soldValue, movement.saleValue);
    }
    transactions.push(pricedClosingRow(movement, runQty, runValue, outwardDisplay));
  }

  const totals = {
    inwardQty: totInQty,
    inwardRate: totInQty > 0 ? totInVal / totInQty : 0,
    inwardValue: totInVal,
    outwardQty: totOutQty,
    outwardRate: totOutQty > 0 ? totOutVal / totOutQty : 0,
    outwardValue: totOutVal,
    soldQty,
    soldValue,
  };

  return { transactions, totals };
}
