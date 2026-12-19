import type { ErpExportVisibility } from "../../helpers/exportVisibility";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Request, Response } from "express";

export function sendFailure(
  res: Response,
  result: {
    success: boolean;
    error?: string;
    mode: "url" | "upload";
    uncertain?: boolean;
    messageId?: string;
    senderInstanceId?: string;
  }
) {
  res.status(result.uncertain ? 409 : 502).json({ message: result.error ?? "WhatsApp send failed" });
  return;
}

export function recipientName(
  customerName: string | null,
  location: { id: number; name: string; whatsappGroupChatId: string | null },
  dateStr: string
) {
  const rawName = customerName
    ? `${customerName} Invoice ${location.name} ${dateStr}`
    : `${location.name} Invoice ${dateStr}`;
  return rawName;
}

export function visibilityFlags(erpVis: ErpExportVisibility) {
  const hideProfitCols = erpVis.hideSelling || erpVis.hideCost;
  const compactMode = true;
  return { hideProfitCols, compactMode };
}

export function selectLocation(
  requestedLocationId: number,
  voucher: {
    id: number;
    shiftId: number | null;
    locationId: number | null;
    isCreditSale: boolean | null;
    voucherDate: string;
  }
) {
  const locationId =
    Number.isInteger(requestedLocationId) && requestedLocationId > 0 ? requestedLocationId : voucher.locationId;
  return locationId;
}

export function restrictPosAccess(
  req: Request,
  voucher: {
    id: number;
    shiftId: number | null;
    locationId: number | null;
    isCreditSale: boolean | null;
    voucherDate: string;
  }
) {
  return req.user && hasRolePermission(req.user.role, "pos.terminal") && voucher.shiftId
    ? { shiftId: voucher.shiftId, userId: req.user.id }
    : null;
}
