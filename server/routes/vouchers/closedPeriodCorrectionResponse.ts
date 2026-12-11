import type { Response } from "express";

/**
 * Sends the response for a closed-period management correction (a current-period
 * reversal + replacement) and reports whether it did; an ordinary edit result is left alone.
 */
export function sendClosedPeriodCorrection(res: Response, result: object): boolean {
  if (!("closedPeriodCorrection" in result && result.closedPeriodCorrection)) return false;
  res.json({ ...result, message: "Correction posted in the current period; original retained." });
  return true;
}
