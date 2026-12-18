import type { Request } from "express";
import type { NormalVoucherMatch } from "../../services/intercompany/normalVoucherMatching";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { verifyPropertiesReceipt as apply } from "../../services/intercompany/verifyPropertiesReceipt";
export async function verifyPropertiesReceipt(req: Request, match: NormalVoucherMatch) {
  const { companyId, role } = await getActiveCompanyPermissionContext(req);
  return apply(match, companyId, role, req.body);
}
