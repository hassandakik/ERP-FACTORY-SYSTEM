import { cents } from "./payment-core/tradeRevisionMath";
import { toMoney } from "../../lib/money";
import { issueOutcome, receiptOutcome } from "../../inventoryHelperReceiptOutcome";
import { D } from "../../inventoryHelperCreateNegativeLayer";

type Balance = { quantity: string; value: string; rate?: string };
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
  const rate =
    balance.rate === undefined
      ? quantity.gt(0)
        ? value.div(quantity).toDecimalPlaces(7)
        : toMoney("0")
      : toMoney(balance.rate);
  if (rate.lt(0)) fail("NEGATIVE_COST_MEMORY");
  return { quantity, value, rate };
}
type State = ReturnType<typeof read>;
function applyOutcome(state: State, outcome: ReturnType<typeof issueOutcome>) {
  if (outcome.shortage || outcome.settledQty.gt(0)) fail("UNPROVEN_NEGATIVE_LAYER");
  state.quantity = toMoney(outcome.newQty.toString());
  state.value = cents(outcome.newValue.toString());
  state.rate = toMoney(outcome.newRate.toFixed(7));
}
function issue(state: State, qty: ReturnType<typeof toMoney>) {
  if (qty.lte(0) || qty.gt(state.quantity)) fail("ISSUE_EXCEEDS_KNOWN_STOCK");
  const previousValue = state.value;
  applyOutcome(
    state,
    issueOutcome(
      new D(state.quantity.toString()),
      new D(state.value.toString()),
      new D(state.rate.toString()),
      new D(qty.toString())
    )
  );
  return previousValue.minus(state.value);
}
function receive(state: State, amount: Balance) {
  const input = read(amount);
  if (input.quantity.isZero()) return;
  applyOutcome(
    state,
    receiptOutcome(
      new D(state.quantity.toString()),
      new D(state.value.toString()),
      new D(state.rate.toString()),
      new D(input.quantity.toString()),
      new D(input.value.toString())
    )
  );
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
  if (current.rate !== undefined && !original.rate.eq(current.rate)) fail("UNRECONCILED_CURRENT_COST_MEMORY");
}

export function verifyOriginalHistory(input: Omit<ReplayInput, "amended">) {
  checkSequence(input.steps);
  const original = read(input.opening);
  receive(original, input.steps[0]);
  for (const step of input.steps.slice(1)) {
    const relief = issue(original, toMoney(step.quantity));
    if (!relief.eq(step.value)) fail("RECORDED_MOVEMENT_VALUE_MISMATCH");
    if (step.type === "sale" && (!step.sale || !relief.eq(step.sale.cost))) fail("UNPROVEN_SALE_OR_COGS");
  }
  reconcileReplay(original, original, input.current);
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
    oldRate: original.rate.toFixed(7),
    newRate: amended.rate.toFixed(7),
    newInventory: amended.value.toFixed(2),
    inventoryDelta: amended.value.minus(original.value).toFixed(2),
    cogsDelta: cogsDelta.toFixed(2),
    changes,
  };
}
