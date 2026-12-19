// Small company fence for print assets. Kept separate from the request cache so
// printing does not pull the API/cache dependency graph into the initial bundle.
let current = { companyId: null as number | null, revision: 0, transitioning: false };

export function setLabelBannerCompanyScope(companyId: number | null, revision: number, transitioning: boolean) {
  current = { companyId, revision, transitioning };
}

export function labelBannerCompanyScope() {
  return current;
}
