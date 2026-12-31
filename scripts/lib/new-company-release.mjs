/**
 * What the new-company release check (scripts/verify-new-company-release.mjs)
 * opens for a brand-new company of each type, and what such a company must
 * never show.
 */

/** Names and special rules of the owner's own companies, in the three interface languages. */
export const OWNER_ONLY_TEXT =
  /hassan|حسن|golden coast|غولدن كوست|\bhadi\b|هادي|GC\s*[–-]\s*LSHI|lubumbashi|لوبومباشي|kinshasa|كينشاسا|\bjnah\b|جناح|kitwe/i;

/** A figure the page could not work out, or a page that failed to open. */
export const BROKEN_FIGURE_TEXT = /\bunavailable\b|something went wrong|failed to load|could not be (uniquely )?verified/i;

/** The first company of a new system must be the one that gets number 1. */
export const NEW_COMPANIES = [
  {
    type: "erp",
    pages: [
      "/",
      "/financial-overview",
      "/net-position-details",
      "/net-profit-report",
      "/sales-report",
      "/analytics",
      "/daybook",
      "/vouchers",
      "/accounts",
      "/supplier-profit-check",
      "/stock?tab=query",
      "/erp/rental/shops",
      "/settings",
    ],
    reads: ["/api/stats/net-profit", "/api/stats/net-profit?stockAdjustments=1"],
  },
  {
    type: "factory",
    pages: [
      "/factory/financial-snapshot",
      "/factory/net-position-details",
      "/factory/production-report",
      "/factory/waste-dispatch",
      "/factory/daybook",
      "/factory/payroll-hub",
      "/factory/settings",
    ],
    reads: [],
  },
  {
    type: "properties",
    pages: [
      "/properties/dashboard",
      "/properties/rentals?tab=payments",
      "/properties/rentals?tab=shops",
      "/properties/net-position-details",
      "/properties/daybook",
      "/properties/settings",
    ],
    reads: [],
  },
  {
    type: "supplier_partner",
    pages: ["/", "/sp/setup", "/sp/reports", "/sp/opening-stock", "/stock-otw", "/daybook", "/accounts"],
    reads: [],
  },
  { type: "retail", pages: ["/", "/retail/inventory", "/daybook", "/accounts"], reads: [] },
];

/** The problems found in what one page showed and requested. */
export function pageProblems({ text, failedRequests }) {
  const problems = failedRequests.map((request) => `request failed: ${request}`);
  if (!text.trim()) problems.push("the page is empty");
  for (const [label, pattern] of [
    ["shows a name of the owner's own companies", OWNER_ONLY_TEXT],
    ["shows a broken figure or page", BROKEN_FIGURE_TEXT],
  ]) {
    const found = pattern.exec(text);
    if (found) {
      const near = text.slice(Math.max(0, found.index - 40), found.index + 60).replace(/\s+/g, " ");
      problems.push(`${label}: "${near.trim()}"`);
    }
  }
  return problems;
}
