import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import { retailAllowedLocationIds } from "../pos/retailLocationAccess";
import { getPosTransferScopes, isStockTransferVoucherType } from "../../services/pos/posDaybookTransferAccess";
import { withPosZmwNativeTotals } from "../../services/pos/posVoucherNativeTotals";
import {
  ActiveCompanyPermissionContextError,
  getActiveCompanyPermissionContext,
} from "../../services/security/activeCompanyPermissionContext";
import { storage } from "../../storage";
import { findCompanyLocation, repeatableRead } from "../../services/reports/offlineLedgerProjections";
import { keepRoutineVoucher } from "../../services/accounting/operationalCorrectionVisibility";
import {
  isInternalFactoryAdvanceReconciliation,
  isInternalHistoricalSupplierCatchup,
} from "../../services/accounting/internalHistoricalSupplierRoutineVisibility";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
export function exactDay(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DAY.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function onlyQuery(req: Request, keys: readonly string[]): boolean {
  return (
    Object.keys(req.query).every((key) => keys.includes(key)) &&
    Object.values(req.query).every((value) => !Array.isArray(value))
  );
}

async function denyNonPosWithoutDaybookPage(req: Request, res: Response): Promise<boolean> {
  const context = await getActiveCompanyPermissionContext(req);
  if (hasRolePermission(context.role, "pos.terminal")) return false;
  if (await hasCompanyFeaturePermissions(req, ["page_pos_daybook"])) return false;
  res.status(403).json({ message: "POS Daybook access required" });
  return true;
}

export async function posDaybookProjection(req: Request, res: Response) {
  const context = await getActiveCompanyPermissionContext(req);
  if (await denyNonPosWithoutDaybookPage(req, res)) return null;
  if (!onlyQuery(req, ["date", "locationId"]) || !exactDay(req.query.date)) {
    res.status(400).json({ message: "An exact date and permitted location are required" });
    return null;
  }
  const locationId = Number(req.query.locationId);
  if (!validPosLocation(req.query.locationId, locationId)) {
    res.status(400).json({ message: "An exact date and permitted location are required" });
    return null;
  }
  const allowed = await retailAllowedLocationIds(req, context.companyId);
  if (allowed && !allowed.has(locationId)) {
    res.status(403).json({ message: "You are not assigned to this Retail location" });
    return null;
  }
  const location = await findCompanyLocation(context.companyId, locationId);
  if (!location) {
    res.status(404).json({ message: "Location not found" });
    return null;
  }
  const raw = (await storage.getVouchersByDateRange(context.companyId, req.query.date, req.query.date)).filter(
    (row) => row.optional === false && (row.voucherType === "Sales" || isStockTransferVoucherType(row.voucherType))
  );
  const transferScopes = await getPosTransferScopes(
    context.companyId,
    raw.filter((row) => isStockTransferVoucherType(row.voucherType)).map((row) => row.id),
    new Map([[location.id, location.name]])
  );
  const visible = raw.flatMap((row) => {
    if (isStockTransferVoucherType(row.voucherType)) {
      const scope = transferScopes.get(row.id);
      return scope ? [{ ...row, locationId, locationName: location.name, totalAmount: "0" }] : [];
    }
    return row.locationId === locationId ? [row] : [];
  });
  if (visible.length > 20_000) {
    res.status(413).json({ message: "Selected POS Daybook day is too large for offline preparation" });
    return null;
  }
  const enriched = await withPosZmwNativeTotals(visible);
  const rows = enriched
    .map((row) => ({
      voucherType: row.voucherType,
      voucherDate: row.voucherDate,
      optional: false,
      totalAmount: row.totalAmount,
      currency: row.currency ?? null,
      nativeZmwTotal: row.nativeZmwTotal ?? null,
      locationId,
      locationName: location.name,
      createdAt: row.createdAt,
    }))
    .sort(
      (left, right) =>
        String(left.createdAt).localeCompare(String(right.createdAt)) ||
        left.voucherType.localeCompare(right.voucherType)
    );
  return { context, location, date: req.query.date, rows };
}

export function sendContextError(res: Response, error: unknown) {
  if (error instanceof ActiveCompanyPermissionContextError)
    return res.status(error.status).json({ message: error.message, code: error.code });
  return res.status(500).json({ message: getErrorMessage(error) });
}

export async function voucherHistoryHandler(req: Request, res: Response) {
  try {
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;
    if (!onlyQuery(req, ["startDate", "endDate"]) || !exactDay(startDate) || !exactDay(endDate) || startDate > endDate)
      return res.status(400).json({ message: "An exact voucher-history date range is required" });
    const rangeDays =
      Math.round((Date.parse(`${endDate}T00:00:00.000Z`) - Date.parse(`${startDate}T00:00:00.000Z`)) / 86_400_000) + 1;
    if (rangeDays > 31) return res.status(400).json({ message: "Voucher history is limited to 31 days" });
    const context = await getActiveCompanyPermissionContext(req);
    const source = await repeatableRead(() => storage.getVouchersByDateRange(context.companyId, startDate, endDate));
    const visible = source.filter(
      (voucher) =>
        keepRoutineVoucher(voucher, req.session.currentRole) &&
        !isInternalHistoricalSupplierCatchup({
          companyId: context.companyId,
          voucherNumber: voucher.voucherNumber,
          description: voucher.description,
          createdAt: voucher.createdAt,
        }) &&
        !isInternalFactoryAdvanceReconciliation({
          companyId: context.companyId,
          id: voucher.id,
          voucherNumber: voucher.voucherNumber,
          voucherDate: voucher.voucherDate,
          description: voucher.description,
        })
    );
    if (visible.length > 5_000)
      return res.status(413).json({ message: "Voucher history is too large for offline preparation" });
    const rows = visible
      .map((voucher) => ({
        id: voucher.id,
        voucherNumber: voucher.voucherNumber,
        voucherType: voucher.voucherType,
        voucherDate: voucher.voucherDate,
        optional: voucher.optional,
        totalAmount: voucher.totalAmount,
        currency: voucher.currency ?? null,
        locationName: voucher.locationName ?? null,
        createdAt: voucher.createdAt,
      }))
      .sort(
        (left, right) =>
          String(right.voucherDate).localeCompare(String(left.voucherDate)) ||
          String(right.createdAt).localeCompare(String(left.createdAt)) ||
          Number(right.id) - Number(left.id)
      );
    return res.json({
      basisVersion: "offline-voucher-history-v1",
      companyId: context.companyId,
      capturedAt: new Date().toISOString(),
      complete: true,
      scope: { startDate, endDate },
      rows,
    });
  } catch (error) {
    return sendContextError(res, error);
  }
}

function validPosLocation(raw: unknown, id: number) {
  return typeof raw === "string" && Number.isSafeInteger(id) && id > 0;
}
