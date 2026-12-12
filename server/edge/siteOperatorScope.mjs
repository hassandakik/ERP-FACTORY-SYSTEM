/** A LAN relay and handover report is site-wide, not an active-company report.
 * Only a deployment-approved site's designated operator company can grant access.
 * The deployment owner must approve that company's Admin/Owner users for the
 * entire site's evidence and controls, not merely that company's own records.
 */
export function parseSiteOperatorCompanyId(value) {
  if (value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value) ||
      !Number.isSafeInteger(Number(value)) || Number(value) > 2147483647) {
    throw new Error("EDGE_SITE_OPERATOR_COMPANY_INVALID");
  }
  return Number(value);
}

export function canOperateLanSite(config, permissionCompanyId, sessionCompanyId) {
  const approved = config?.siteOperatorCompanyId;
  return config?.mode === "lan" &&
    Number.isSafeInteger(approved) && approved > 0 &&
    approved === permissionCompanyId && approved === sessionCompanyId;
}
