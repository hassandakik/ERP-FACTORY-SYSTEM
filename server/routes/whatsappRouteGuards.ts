import type { NextFunction, Request, Response } from "express";
import { requireExportAccess } from "../lib/permissionMiddleware";

const whatsappSend = requireExportAccess("exp_whatsapp_send");
const SETTINGS_ROLES = new Set(["Admin", "Developer", "Owner"]);

/**
 * Reads of the company WhatsApp account itself: its chat list (contact names,
 * phone numbers and group ids) and its connection state. Only the people who
 * configure WhatsApp settings (Admin, Owner, Developer) or who may send through
 * the account (exp_whatsapp_send) need them; every caller is a Settings page
 * that saves through a route guarded by one of the two.
 */
export function requireWhatsAppAccountAccess(req: Request, res: Response, next: NextFunction): void {
  if (SETTINGS_ROLES.has(String(req.session?.currentRole ?? ""))) {
    next();
    return;
  }
  void whatsappSend(req, res, next);
}
