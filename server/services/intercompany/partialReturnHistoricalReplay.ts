import { cents } from "./payment-core/tradeRevisionMath";
import { toMoney } from "../../lib/money";

type Balance = { quantity: string; value: string };
type Step = {
  id: number;
  type: "receipt" | "sale" | "return";
  quantity: string;
  value: string;
  sale?: { id: number; cost: string; revenue: string };
};
type ReplayInput = { opening: Balance; current: Balance; steps: Step[]; amended: Balance };

function fail(reason: string): never {
  throw Error(reason);
}
function read(balance: Balance) {
  const quantity = toMoney(balance.quantity);
  const value = cents(balance.value);
  if (quantity.lt(0) || value.lt(0) || (quantity.isZero() && !value.isZero())) fail("NEGATIVE_OR_INCONSISTENT_STOCK");
  return { quantity, value };
}
type State = ReturnType<typeof read>;
function issue(state: State, qty: ReturnType<typeof toMoney>) {
  if (qty.lte(0) || qty.gt(state.quantity)) fail("ISSUE_EXCEEDS_KNOWN_STOCK");
  const relief = qty.eq(state.quantity) ? state.value : cents(state.value.times(qty).div(state.quantity));
  state.quantity = state.quantity.minus(qty);
  state.value = state.value.minus(relief);
  return relief;
}
function receive(state: State, amount: Balance) {
  const input = read(amount);
  state.quantity = state.quantity.plus(input.quantity);
  state.value = state.value.plus(input.value);
}
function equal(a: State, b: State) {
  return a.quantity.eq(b.quantity) && a.value.eq(b.value);
}

function saleStep(amended: State, step: Step, relief: ReturnType<typeof cents>) {
  if (!step.sale || !cents(step.sale.cost).eq(relief)) fail("UNPROVEN_SALE_OR_COGS");
  const newCost = issue(amended, toMoney(step.quantity));
  return {
    movementId: step.id,
    saleLineId: step.sale.id,
    oldCost: relief.toFixed(2),
    newCost: newCost.toFixed(2),
    revenue: cents(step.sale.revenue).toFixed(2),
    newProfit: cents(step.sale.revenue).minus(newCost).toFixed(2),
  };
}
function checkSequence(steps: Step[]) {
  if (steps[0]?.type !== "receipt" || steps.filter((s) => s.type === "receipt").length !== 1)
    fail("MISSING_OR_AMBIGUOUS_RECEIPT");
  if (steps.filter((s) => s.type === "return").length > 1) fail("DUPLICATE_RETURN");
  if (new Set(steps.map((s) => s.id)).size !== steps.length) fail("DUPLICATE_MOVEMENT");
}
function issueStep(original: State, amended: State, step: Step) {
  const relief = issue(original, toMoney(step.quantity));
  if (!relief.eq(step.value)) fail("RECORDED_MOVEMENT_VALUE_MISMATCH");
  return step.type === "return" ? null : saleStep(amended, step, relief);
}
function reconcileReplay(original: State, amended: State, current: Balance) {
  if (!equal(original, read(current))) fail("UNRECONCILED_CURRENT_STOCK");
  if (!original.quantity.eq(amended.quantity)) fail("AMENDED_QUANTITY_MISMATCH");
}

/** Only sale/return movements with verified source evidence; other flows are blocked by caller. */
export function replayPartialReturnHistory(input: ReplayInput) {
  checkSequence(input.steps);
  const original = read(input.opening),
    amended = read(input.opening);
  receive(original, input.steps[0]);
  receive(amended, input.amended);
  const changes = input.steps.slice(1).flatMap((step) => {
    const change = issueStep(original, amended, step);
    return change ? [change] : [];
  });
  reconcileReplay(original, amended, input.current);
  const cogsDelta = changes.reduce((total, row) => total.plus(row.newCost).minus(row.oldCost), cents(0));
  return {
    quantity: amended.quantity.toFixed(3),
    oldInventory: original.value.toFixed(2),
    newInventory: amended.value.toFixed(2),
    inventoryDelta: amended.value.minus(original.value).toFixed(2),
    cogsDelta: cogsDelta.toFixed(2),
    changes,
  };
}
