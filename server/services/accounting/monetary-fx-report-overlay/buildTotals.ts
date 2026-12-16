// Extracted from ./monetaryFxReportOverlay.ts
import Decimal from "decimal.js";
import { type MonetaryNetPositionPayload } from "./monetaryFxReportOverlayHelpers";

export function buildTotals(
  payload: MonetaryNetPositionPayload,
  forUs: NonNullable<MonetaryNetPositionPayload["forUs"]>,
  onUs: NonNullable<MonetaryNetPositionPayload["onUs"]>
) {
  return {
    forUs: new Decimal(forUs.total ?? payload.forUsTotal ?? 0),
    onUs: new Decimal(onUs.total ?? payload.onUsTotal ?? 0),
  };
}
