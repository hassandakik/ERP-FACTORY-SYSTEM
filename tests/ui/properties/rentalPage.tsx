/** The shared rental page as Properties, ERP and Factory open it, with one leased and one vacant unit. */
import { screen, within } from "@testing-library/react";
import PropertyRentalPage from "@/pages/properties/PropertyRentalPage";
import type { Contract, LedgerRow, Payment, Unit } from "@/pages/properties/property-rental/types";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";

export const PROPERTIES = "/api/properties/rental";
export const ERP = "/api/erp/rental";
export const FACTORY = "/api/factory/rental";
export const today = () => new Date().toISOString().slice(0, 10);

export const contract = (id: number, fields: Partial<Contract> = {}): Contract => ({
  id,
  companyId: 1,
  unitId: id,
  tenantName: `Tenant ${id}`,
  guaranteePeriod: "3 MONTHS",
  guaranteeAmount: "600.00",
  guaranteePostedAmount: "0.00",
  rentalAmount: "200.00",
  startDate: "2026-01-05",
  status: "ACTIVE",
  notes: null,
  statementNote: null,
  guaranteePostedToStatement: false,
  isInternal: false,
  linkedCompanyId: null,
  currency: "USD",
  ...fields,
});
export const unit = (id: number, unitNumber: string, fields: Partial<Unit> = {}): Unit => ({
  id,
  unitType: "WAREHOUSE",
  locationGroup: "KOLWEZI",
  unitNumber,
  size: null,
  dimensions: "35 X 12",
  notes: null,
  contract: contract(id),
  outstanding: 200,
  prepaidCredit: 0,
  totalPaid: 400,
  isShared: false,
  ...fields,
});
export const payment = (id: number, fields: Partial<Payment> = {}): Payment => ({
  id,
  amount: "200.00",
  currency: "USD",
  paymentDate: "2026-02-05",
  forYear: 2026,
  forMonth: 2,
  cashAccountId: 71,
  notes: null,
  ...fields,
});
export const month = (id: number, monthNumber: number, fields: Partial<LedgerRow> = {}): LedgerRow => ({
  id,
  year: 2026,
  month: monthNumber,
  expectedAmount: "200.00",
  paidAmount: "0.00",
  isDue: true,
  expectedAsOf: 200,
  effectivePaidAmount: 0,
  allPostedPaid: 0,
  ...fields,
});

const MODULES = {
  PROPERTIES: { base: PROPERTIES, prefix: "properties-rental-warehouses", companyType: "properties" },
  ERP: { base: ERP, prefix: "erp-rental-shops", companyType: "erp" },
  FACTORY: { base: FACTORY, prefix: "factory-rental-shops", companyType: "factory" },
} as const;

interface RentalOptions extends RenderPageOptions {
  module?: keyof typeof MODULES;
  unitType?: "WAREHOUSE" | "SHOP";
  units?: Unit[];
  /** Extra fields of the unit detail reply. */
  detail?: Record<string, unknown>;
}

export function openRentals({ module = "PROPERTIES", unitType, units, detail, ...options }: RentalOptions = {}) {
  const { base, prefix, companyType } = MODULES[module];
  const type = unitType ?? (module === "PROPERTIES" ? "WAREHOUSE" : "SHOP");
  const rows = units ?? [unit(1, "A1", { unitType: type }), unit(2, "A2", { unitType: type, contract: null })];
  const page = renderPage(<PropertyRentalPage rentalModule={module} unitType={type} testIdPrefix={prefix} />, {
    ...options,
    company: { companyType, ...options.company },
    api: (api) => {
      api.get(`${base}/units`, rows);
      api.get(`${base}/cash-accounts`, [
        { id: 71, name: "Main cash", code: "1001", accountType: "Cash" },
        { id: 72, name: "Rent cashbox", code: "PROP-RENT-CASH", accountType: "Cash" },
      ]);
      api.get(`${base}/units/:id/detail`, ({ params }) => {
        const row = rows.find((entry) => String(entry.id) === params.id);
        return {
          unit: row,
          contract: row?.contract ?? null,
          ledger: [],
          postedPayments: [],
          scheduledPayments: [],
          guaranteePayments: [],
          pastContracts: [],
          ...detail,
        };
      });
      api.get("/api/companies", [
        { id: 1, name: "Company One" },
        { id: 8, name: "Sister Co" },
      ]);
      options.api?.(api);
    },
  });
  return { page, base, id: (name: string) => name.replace("*", prefix) };
}

/** Open a unit's action dialog, optionally on one of its tabs. */
export async function openUnit(page: RenderedPage, unitNumber: string, tab?: string | RegExp) {
  await page.user.click(await screen.findByRole("button", { name: `Manage ${unitNumber}` }));
  const dialog = await screen.findByRole("dialog");
  const tabs = await within(dialog).findByRole("tablist", { name: "Rental unit actions" });
  if (tab) await page.user.click(within(tabs).getByRole("tab", { name: tab }));
  return within(dialog);
}
