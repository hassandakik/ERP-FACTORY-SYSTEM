/** Server replies and first steps shared by the Properties cutover tests. */
import { screen } from "@testing-library/react";
import POImport from "@/pages/poimport/POImport";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const API = "/api/intercompany-container-trading";
export const ERP = 4;
const company = (id: number, name: string, fields: Record<string, unknown> = {}) => ({
  id,
  name,
  companyType: "erp",
  active: true,
  baseCurrency: "USD",
  parentCompanyId: ERP,
  ...fields,
});
const supplier = (sourceSupplierId: number, sourceName: string, fields: Record<string, unknown> = {}) => ({
  sourceSupplierId,
  sourceName,
  sourceCode: `S${sourceSupplierId}`,
  active: true,
  deleted: false,
  signedClosing: "-500.00",
  relatedPoCount: 1,
  partnerCompanyIds: [],
  partnerJournalCompanyIds: [],
  proposedAction: "create",
  evidence: "Ledger evidence",
  identityReviewReasons: [],
  financialHolds: [],
  ...fields,
});
export const candidate = (containerId: number, companyId: number, cost: string | null) => ({
  containerId,
  companyId,
  containerNumber: `ABCU000000${containerId}`,
  cost,
  mixedOrMultiplePos: false,
  poIds: [containerId * 10],
});
export function baseline(asOf: string, fields: Record<string, unknown> = {}) {
  return {
    digest: "base-1",
    data: {
      propertiesCompanyId: 1,
      erpCompanyId: ERP,
      asOf,
      globalParentValue: "4",
      topology: [
        company(1, "Properties", { companyType: "properties", parentCompanyId: ERP }),
        company(ERP, "Hadi", { parentCompanyId: null }),
        company(5, "Kolwezi"),
        company(6, "Partner Co", { companyType: "supplier_partner" }),
      ],
      phase2Review: {
        supplierReview: [
          supplier(31, "Acme"),
          supplier(32, "Settled Partner", {
            proposedAction: "hold",
            signedClosing: "0.00",
            partnerCompanyIds: [6],
            identityReviewReasons: ["Partner company"],
          }),
        ],
        parentReview: [
          {
            poId: 20,
            companyId: 5,
            containerId: 2,
            containerNumber: "ABCU0000002",
            otw: true,
            status: "held",
            parentVoucherId: null,
            parentReceivableAccountId: null,
            heldReasons: ["No unique parent journal"],
            localCorrectionReviewRequired: false,
          },
        ],
        creditReview: [
          { companyId: 5, childCreditAccountId: 501, originalParentReceivableAccountId: 401, heldReasons: [] },
        ],
      },
      containers: [candidate(1, ERP, "100.50"), candidate(2, 5, "200.25"), candidate(3, 5, "10")],
      internalSupplierIds: [],
      creditSettings: [{ companyId: 5, parentCreditAccountId: 501 }],
      creditBalances: [{ companyId: 5, childBalance: "-300.00", parentBalance: "300.00" }],
      summary: {
        isFormerParent: true,
        containers: 3,
        landedTotal: "310.75",
        suppliers: 2,
        historicalPos: 12,
        issueCount: 0,
        closedCompanyIds: [],
      },
      postingAuthorized: false,
      ...fields,
    },
  };
}
export const VERIFIED = {
  baselineDigest: "base-1",
  frozenDigest: "frozen",
  supplierPlanDigest: "plan",
  otwDigest: "otw-1",
  parentDigest: "parent-1",
  provisioningDigest: "setup-1",
  containerIds: [3, 1, 2],
  heldContainers: [],
  groupHolds: [],
  parentHolds: [],
  heldSupplierIds: [],
  supplierCount: 1,
  signedSupplierTotal: "-500.00",
  plannedSetup: { ledgers: 4, suppliers: 2, relationships: 1 },
  retainedPartnerSuppliers: [{ sourceSupplierId: 32, partnerCompanyId: 6 }],
  pairRows: [
    {
      companyId: 5,
      companyName: "Kolwezi",
      oldCreditAccountId: 501,
      oldParentReceivableAccountId: 401,
      oldCreditBalance: "-300.00",
      oldParentReceivableBalance: null,
    },
  ],
  postingAuthorized: false,
  productionActivationAuthorized: false,
};
export const COMMITTED = {
  id: 900,
  createdAt: "2026-12-01",
  payload: {
    committed: true,
    database: "erp_test",
    baselineDigest: "base-1",
    convertedContainers: 3,
    otwSummary: {
      landedTotal: "310.75",
      originalLineCount: 14,
      supplierIds: [31],
      protectedHistory: { unchanged: true, containers: 7, purchaseOrders: 12, lines: 40 },
    },
    independentConsolidation: { passed: true, checkedPairCount: 2 },
  },
};
const PRODUCTION_OFF = {
  enabled: false,
  result: null,
  expected: { containers: 3, landed: "310.75", suppliers: 1, excluded: 1, protectedPoReferences: 12 },
};
export const REVIEW_ROW = {
  poId: 1,
  companyName: "Hadi",
  poNumber: "PO-1",
  containerNumber: null,
  containerStatus: null,
  supplierName: null,
  voucherDate: null,
  currency: "USD",
  baseCost: null,
  voucherTotal: null,
  siblingPoCount: 1,
  lineCount: 3,
  reviewCategory: "fx-review",
  transferScope: "otw-review",
};

export function openReview(options: RenderPageOptions = {}) {
  return renderPage(<POImport />, {
    company: { companyType: "properties" },
    role: "Developer",
    ...options,
    api: (api) => {
      api.get(`${API}/setup`, { sourceCompanyId: 1, destinations: [], suppliers: [], policies: [] });
      api.get(`${API}/existing-po-review`, {
        sourceCompanyId: 1,
        companies: [{ id: ERP, name: "Hadi" }],
        rows: [REVIEW_ROW],
        nextAfterId: null,
      });
      api.get(`${API}/cutover-baseline`, ({ query }) => baseline(query.get("asOf") ?? ""));
      api.post(`${API}/historical-otw-preview`, VERIFIED);
      api.get(`${API}/test-cutover-status`, { enabled: true, database: "erp_test", result: null });
      api.get(`${API}/production-cutover-status`, PRODUCTION_OFF);
      options.api?.(api);
    },
  });
}
export const button = (name: string | RegExp) => screen.getByRole("button", { name });
export const click = (page: RenderedPage, name: string | RegExp) => page.user.click(button(name));

export async function openCompany(page: RenderedPage) {
  await click(page, "Review existing POs");
  await screen.findByRole("option", { name: "Hadi" });
  await page.user.selectOptions(screen.getByLabelText("Company"), String(ERP));
  return screen.findByTestId("properties-quick-cutover");
}
