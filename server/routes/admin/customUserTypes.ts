import type { Request, Response } from "express";
import { readCustomTypes, saveCustomType } from "../../services/security/customUserTypeManagement";
import { typeEditSchema } from "../../services/security/customUserTypes";

export async function readTypes(req: Request, res: Response) {
  const companyId = req.session.currentCompanyId;
  if (!companyId || String(companyId) !== req.query.companyId) {
    return res.status(409).json({ message: "Reload the selected company." });
  }
  const directory = await readCustomTypes(companyId, req.session.userId);
  return res.set("Cache-Control", "no-store").json(directory);
}

export async function writeTypes(req: Request, res: Response) {
  const input = typeEditSchema.parse(req.body.customType);
  const actor = req.session.userId;
  if (!actor || input.companyId !== req.session.currentCompanyId) {
    return res.status(409).json({ message: "Reload the selected company." });
  }
  const message = await saveCustomType(input, actor, req.session.username || "unknown");
  if (message) return res.status(409).json({ message });
  return res.json({ revision: input.revision + 1 });
}
