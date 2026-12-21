import type { Request, Response } from "express";
import { parseCustomSimulation } from "../../services/security/customSimulationInput";
import { simulateCustomEmployeeAccess } from "../../services/security/customEmployeeAccessSimulation";

export async function sendCustomAccessSimulation(req: Request, res: Response, companyId: number) {
  res.set("Cache-Control", "private, no-store");
  const input = parseCustomSimulation(req.query.method, req.query.path);
  if (!input) return res.status(400).json({ message: "Choose a supported method and concrete local API path." });
  const result = await simulateCustomEmployeeAccess(companyId, req.params.userId, input);
  if (!result) return res.status(404).json({ message: "User is not assigned to this company" });
  return res.json(result);
}
