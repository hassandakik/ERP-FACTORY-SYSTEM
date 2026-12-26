import { moneyString } from "../../../lib/money";
import Decimal from "decimal.js";
import { GOLDEN_COAST_CUTOVER_DATE, GOLDEN_COAST_CUTOVER_FIFO_SOURCE } from "./goldenCoastCutoverFifo";
import { goldenCoastExistingPositionCarryForwardVoucherNumber } from "./goldenCoastCutoverMarkers";
import { positiveNumberIdCheck } from "../../../lib/requiredValue";

export interface ExistingPositionInventoryRow {
  inventoryId: number;
  locationId: number;
  stockItemId: number;
  articleCode: string;
  description?: string | null;
  quantity: string | number;
  averageRate: string | number;
  locationName?: string | null;
}

export interface ExistingPositionOtwContainerRow {
  containerId: number;
  containerNumber: string;
  valueUsd: string | number;
}

export interface ExistingPositionCarryForwardAccounts {
  stockInHandAccountId: number;
  stockOtwAccountId: number;
  openingBalanceClearingAccountId: number;
}

export interface ExistingPositionFifoMovement {
  companyId: number;
  sourceType: typeof GOLDEN_COAST_CUTOVER_FIFO_SOURCE;
  articleCode: string;
  description: string;
  stockItemId: number;
  locationId: number;
  qtyIn: string;
  qtyRemaining: string;
  baseUnitCostUsd: string;
  landedUnitCostUsd: string;
  finalUnitCostUsd: string;
}

export interface ExistingPositionCarryForwardPlan {
  cutoverDate: string;
  companyId: number;
  voucherNumber: string;
  stockInHandUsd: string;
  stockOtwUsd: string;
  totalPositionUsd: string;
  inventoryRowCount: number;
  fifoMovementCount: number;
  locations: Array<{ locationId: number; locationName: string; quantity: string; valueUsd: string; rowCount: number }>;
  otwContainers: Array<{ containerId: number; containerNumber: string; valueUsd: string }>;
  journalEntries: Array<{
    ledgerAccountId: number;
    debitAmount: string;
    creditAmount: string;
    narration: string;
  }>;
  fifoMovements: ExistingPositionFifoMovement[];
}

export class GoldenCoastExistingPositionCarryForwardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoldenCoastExistingPositionCarryForwardError";
  }
}

const positiveId = positiveNumberIdCheck((message) => new GoldenCoastExistingPositionCarryForwardError(message));

function decimal(value: string | number, label: string): Decimal {
  try {
    const parsed = new Decimal(value);
    if (!parsed.isFinite()) throw new Error("not finite");
    return parsed;
  } catch {
    throw new GoldenCoastExistingPositionCarryForwardError(`${label} must be numeric`);
  }
}

function unitCost(value: Decimal): string {
  return value.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed(6);
}

function quantity(value: Decimal): string {
  return value.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4);
}

type LocationTotals = Map<number, { locationName: string; quantity: Decimal; value: Decimal; rowCount: number }>;

function positionError(message: string) {
  return new GoldenCoastExistingPositionCarryForwardError(message);
}

/** The checked identities of one inventory row; an inventory id or an item in a location may appear only once. */
function readInventoryIdentity(row: ExistingPositionInventoryRow, seen: { rows: Set<number>; places: Set<string> }) {
  const inventoryId = positiveId(row.inventoryId, "inventoryId");
  const locationId = positiveId(row.locationId, `inventory ${inventoryId} locationId`);
  const stockItemId = positiveId(row.stockItemId, `inventory ${inventoryId} stockItemId`);
  const articleCode = String(row.articleCode ?? "").trim();
  if (!articleCode) throw positionError(`inventory ${inventoryId} is missing an article code`);
  if (seen.rows.has(inventoryId)) throw positionError(`duplicate inventory row ${inventoryId}`);
  const place = `${stockItemId}:${locationId}`;
  if (seen.places.has(place)) throw positionError(`duplicate stock item/location snapshot ${place}`);
  seen.rows.add(inventoryId);
  seen.places.add(place);
  return { inventoryId, locationId, stockItemId, articleCode };
}

function readInventoryAmounts(row: ExistingPositionInventoryRow, inventoryId: number) {
  const rowQuantity = decimal(row.quantity, `inventory ${inventoryId} quantity`);
  const rate = decimal(row.averageRate, `inventory ${inventoryId} averageRate`);
  if (rowQuantity.isNegative() || rate.isNegative()) {
    throw positionError(`inventory ${inventoryId} quantity and average rate cannot be negative`);
  }
  return { rowQuantity, rate };
}

function addToLocation(
  totals: LocationTotals,
  locationId: number,
  name: string | null | undefined,
  moved: Decimal,
  value: Decimal
) {
  const location = totals.get(locationId) ?? {
    locationName: String(name ?? `Location #${locationId}`),
    quantity: new Decimal(0),
    value: new Decimal(0),
    rowCount: 0,
  };
  location.quantity = location.quantity.plus(moved);
  location.value = location.value.plus(value);
  location.rowCount += 1;
  totals.set(locationId, location);
}

/** Checks every inventory row and turns it into FIFO movements, location totals and the stock-in-hand value. */
function readInventorySnapshot(companyId: number, inventory: readonly ExistingPositionInventoryRow[]) {
  const seen = { rows: new Set<number>(), places: new Set<string>() };
  const locationTotals: LocationTotals = new Map();
  const fifoMovements: ExistingPositionFifoMovement[] = [];
  let stockInHand = new Decimal(0);

  for (const row of inventory) {
    const { inventoryId, locationId, stockItemId, articleCode } = readInventoryIdentity(row, seen);
    const { rowQuantity, rate } = readInventoryAmounts(row, inventoryId);
    const rowValue = rowQuantity.times(rate);
    addToLocation(locationTotals, locationId, row.locationName, rowQuantity, rowValue);

    if (rowQuantity.isZero()) continue;
    if (rate.isZero()) throw positionError(`inventory ${inventoryId} has positive quantity with zero average rate`);

    stockInHand = stockInHand.plus(rowValue);
    const finalUnitCost = unitCost(rate);
    fifoMovements.push({
      companyId,
      sourceType: GOLDEN_COAST_CUTOVER_FIFO_SOURCE,
      articleCode,
      description: `Golden Coast ${GOLDEN_COAST_CUTOVER_DATE} existing-position FIFO snapshot from ERP inventory #${inventoryId}`,
      stockItemId,
      locationId,
      qtyIn: quantity(rowQuantity),
      qtyRemaining: quantity(rowQuantity),
      baseUnitCostUsd: finalUnitCost,
      landedUnitCostUsd: finalUnitCost,
      finalUnitCostUsd: finalUnitCost,
    });
  }

  return { locationTotals, fifoMovements, stockInHand };
}

function readOtwContainers(rows: readonly ExistingPositionOtwContainerRow[]) {
  const seenContainerIds = new Set<number>();
  return rows.map((container) => {
    const containerId = positiveId(container.containerId, "containerId");
    if (seenContainerIds.has(containerId)) {
      throw new GoldenCoastExistingPositionCarryForwardError(`duplicate OTW container ${containerId}`);
    }
    seenContainerIds.add(containerId);
    const valueUsd = decimal(container.valueUsd, `container ${containerId} valueUsd`);
    if (valueUsd.isNegative()) {
      throw new GoldenCoastExistingPositionCarryForwardError(`container ${containerId} valueUsd cannot be negative`);
    }
    const containerNumber = String(container.containerNumber ?? "").trim();
    if (!containerNumber) {
      throw new GoldenCoastExistingPositionCarryForwardError(`container ${containerId} is missing a container number`);
    }
    return { containerId, containerNumber, valueUsd: moneyString(valueUsd) };
  });
}

export function buildGoldenCoastExistingPositionCarryForwardPlan(input: {
  companyId: number;
  accounts: ExistingPositionCarryForwardAccounts;
  inventory: readonly ExistingPositionInventoryRow[];
  otwContainers: readonly ExistingPositionOtwContainerRow[];
}): ExistingPositionCarryForwardPlan {
  const companyId = positiveId(input.companyId, "companyId");
  const accountIds = Object.entries(input.accounts).map(([label, value]) => positiveId(value, label));

  validateDistinctAccounts();

  const { locationTotals, fifoMovements, stockInHand } = readInventorySnapshot(companyId, input.inventory);
  const otwContainers = readOtwContainers(input.otwContainers);
  const stockOtw = otwContainers.reduce((sum, container) => sum.plus(container.valueUsd), new Decimal(0));
  const totalPosition = stockInHand.plus(stockOtw);
  if (totalPosition.lte(0)) {
    throw new GoldenCoastExistingPositionCarryForwardError(
      "The existing Stock in Hand and Stock OTW position is empty; there is nothing to carry forward"
    );
  }

  const description = `Golden Coast existing position carry-forward — ${GOLDEN_COAST_CUTOVER_DATE}`;
  const journalEntries: ExistingPositionCarryForwardPlan["journalEntries"] = [];

  postStockInHand();

  postStockInTransit();
  journalEntries.push({
    ledgerAccountId: input.accounts.openingBalanceClearingAccountId,
    debitAmount: "0.00",
    creditAmount: moneyString(totalPosition),
    narration: `${description} — existing jointly owned position clearing`,
  });

  return {
    cutoverDate: GOLDEN_COAST_CUTOVER_DATE,
    companyId,
    voucherNumber: goldenCoastExistingPositionCarryForwardVoucherNumber(companyId),
    stockInHandUsd: moneyString(stockInHand),
    stockOtwUsd: moneyString(stockOtw),
    totalPositionUsd: moneyString(totalPosition),
    inventoryRowCount: input.inventory.length,
    fifoMovementCount: fifoMovements.length,
    locations: [...locationTotals.entries()]
      .sort(([left], [right]) => left - right)
      .map(([locationId, value]) => ({
        locationId,
        locationName: value.locationName,
        quantity: quantity(value.quantity),
        valueUsd: moneyString(value.value),
        rowCount: value.rowCount,
      })),
    otwContainers,
    journalEntries,
    fifoMovements,
  };

  function postStockInTransit() {
    if (stockOtw.gt(0)) {
      journalEntries.push({
        ledgerAccountId: input.accounts.stockOtwAccountId,
        debitAmount: moneyString(stockOtw),
        creditAmount: "0.00",
        narration: `${description} — Stock OTW from existing active containers`,
      });
    }
  }

  function postStockInHand() {
    if (stockInHand.gt(0)) {
      journalEntries.push({
        ledgerAccountId: input.accounts.stockInHandAccountId,
        debitAmount: moneyString(stockInHand),
        creditAmount: "0.00",
        narration: `${description} — Stock in Hand from existing ERP inventory`,
      });
    }
  }

  function validateDistinctAccounts() {
    if (new Set(accountIds).size !== accountIds.length) {
      throw new GoldenCoastExistingPositionCarryForwardError(
        "Stock in Hand, Stock OTW, and Opening Balance Clearing must be distinct accounts"
      );
    }
  }
}
