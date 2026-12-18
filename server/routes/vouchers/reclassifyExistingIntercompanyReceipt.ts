import type { Request } from "express";
import type { NormalVoucherMatch } from "../../services/intercompany/normalVoucherMatching";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import { reclassifyExistingIntercompanyReceipt as apply } from "../../services/intercompany/reclassifyExistingIntercompanyReceipt";
export async function reclassifyExistingIntercompanyReceipt(
  req: Request,
  voucherId: number,
  match: NormalVoucherMatch
) {
  const access = await getActiveCompanyPermissionContext(req);

  return apply(voucherId, match, access, req.session.username, req.body);
}
