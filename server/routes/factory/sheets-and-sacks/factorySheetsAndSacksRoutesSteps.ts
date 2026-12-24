// Extracted from ./factorySheetsAndSacksRoutes.ts
import type { Request, Response } from "express";
import { getFactoryCompanyId, hasWriteAccess } from "./factorySheetsAndSacksRoutesHelpers";
import { apiError } from "@shared/i18n/serverMessages";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

/** The numeric fields of an item update, parsed; an invalid one answers 400. */
export function itemNumbersStep1(
  res: Response,
  { quantity, unitPrice, packQty, pcsPerPack }: Record<"quantity" | "unitPrice" | "packQty" | "pcsPerPack", unknown>
) {
  // The text fields above normalize blanks to null so COALESCE keeps the
  // stored value. The numeric ones used `?? null`, which let a blank
  // string through to a numeric column — "invalid input syntax for type
  // numeric" as a 500. Treat blank as absent like the text fields, and
  // reject a value that is present but not a number.
  //
  // pack_qty and pcs_per_pack are INTEGER columns, so they need the
  // integer check too: a finite 1.5 would otherwise reach them and fail
  // the query the same way, which the parseInt these replaced did not do.
  type ParsedNumber = { ok: true; value: number | null } | { ok: false };
  const parseNumber = (value: unknown, integerOnly: boolean): ParsedNumber => {
    if (value === undefined || value === null || value === "") return { ok: true, value: null };
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return { ok: false };
    if (integerOnly && !Number.isInteger(parsed)) return { ok: false };
    return { ok: true, value: parsed };
  };
  const parsedQuantity = parseNumber(quantity, false);
  const parsedUnitPrice = parseNumber(unitPrice, false);
  const parsedPackQty = parseNumber(packQty, true);
  const parsedPcsPerPack = parseNumber(pcsPerPack, true);
  if (!parsedQuantity.ok) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid quantity", field: "quantity" }) };
  }
  if (!parsedUnitPrice.ok) {
    return {
      done: true as const,
      value: res.status(400).json({ ...apiError("REQUEST_VALIDATION_FAILED"), field: "unitPrice" }),
    };
  }
  if (!parsedPackQty.ok) {
    return {
      done: true as const,
      value: res.status(400).json({ ...apiError("REQUEST_VALIDATION_FAILED"), field: "packQty" }),
    };
  }
  if (!parsedPcsPerPack.ok) {
    return {
      done: true as const,
      value: res.status(400).json({ ...apiError("REQUEST_VALIDATION_FAILED"), field: "pcsPerPack" }),
    };
  }
  const quantityParam = parsedQuantity.value;
  const unitPriceParam = parsedUnitPrice.value;
  const packQtyParam = parsedPackQty.value;
  const pcsPerPackParam = parsedPcsPerPack.value;
  return { done: false as const, quantityParam, unitPriceParam, packQtyParam, pcsPerPackParam };
}

/** Company, item id, write access and the pieces/packs of a restock or deduct request. */
export async function stockMoveRequestStep1(req: Request, res: Response, piecesMessage: string) {
  const companyId = getFactoryCompanyId(req);
  const id = parseInt(req.params.id);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };
  if (!(await hasWriteAccess(req, companyId))) {
    return { done: true as const, value: res.status(403).json({ message: "Access denied" }) };
  }

  const pieces = parseInt(req.body.pieces) || 0;
  const packs = req.body.packs != null ? parseInt(req.body.packs) : null;
  if (pieces <= 0) return { done: true as const, value: res.status(400).json({ message: piecesMessage }) };
  return { done: false as const, companyId, id, pieces, packs };
}
