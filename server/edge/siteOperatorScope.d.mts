export function parseSiteOperatorCompanyId(value: string | undefined): number | null;
export function canOperateLanSite(
  config: { mode: string; siteOperatorCompanyId?: number | null },
  permissionCompanyId: unknown,
  sessionCompanyId: unknown
): boolean;
