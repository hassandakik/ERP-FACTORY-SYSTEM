import type { Request } from "express";
import { assertCompanyAccess } from "../../../security/companyAccessBoundary";
export async function assertLinkableCompany(
  req: Request,
  companyId: number,
  linkedCompanyId: number | null | undefined
) {
  if (linkedCompanyId === null || linkedCompanyId === undefined || linkedCompanyId === companyId) return;
  await assertCompanyAccess(String(req.session.userId ?? ""), linkedCompanyId);
}
