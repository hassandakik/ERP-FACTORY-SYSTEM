/** Sack Management opened by a Retail owner who also runs the Factory, on a small in-memory sack ledger. */
import { useEffect, type ReactNode } from "react";
import { screen, within } from "@testing-library/react";
import { CompanyContext, useCompany, type Company } from "@/contexts/CompanyContext";
import { RetailSackManagementButton } from "@/pages/retail/RetailSackManagement";
import type { Intake } from "@/pages/retail/useSackIntakeQueries";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

import { useSackManagement } from "@/pages/retail/useSackManagement";
import { useSackOperatorAccess } from "@/pages/retail/useSackOperatorAccess";
import { SackDraftSection } from "@/pages/retail/SackIntakeSections";
import { SackReceiptDetails } from "@/pages/retail/SackReceiptDetails";

// Exercise the external draft workflow independently of the Factory-only management dialog.
export function ExternalDraftFixture() {
  const model = useSackManagement(7, useSackOperatorAccess(7));
  const { setSource } = model;
  useEffect(() => setSource("external"), [setSource]);
  return (
    <>
      <SackDraftSection model={model} />
      {model.selected !== null && <SackReceiptDetails model={model} />}
    </>
  );
}
export const SACKS = "/api/retail/sack-intake";
export const SACK = `${SACKS}/:id`;
export const RETAIL_COMPANY = { id: 7, name: "Shop", companyType: "retail" as const };
export const SUPPLIER = { id: 2, code: "SUP-2", name: "Atlas", legalName: "Atlas Textile" };
export const RECEIVING = { id: 5, code: "RCV", name: "Receiving", active: true };
const FACTORY: Company = {
  id: 11,
  code: "FAC",
  name: "Sorting plant",
  active: true,
  role: "Owner",
  companyType: "factory",
};

export function WithFactory({ children }: { children: ReactNode }) {
  const value = useCompany();
  return (
    <CompanyContext.Provider value={{ ...value, companies: [...value.companies, FACTORY] }}>
      {children}
    </CompanyContext.Provider>
  );
}

export const sack = (fields: Partial<Intake> = {}): Intake => ({
  operationId: 8,
  sackReference: "EXT-8",
  baleType: "Summer mix",
  sourceType: "external",
  receiptKind: "external",
  status: "draft",
  supplierId: 2,
  locationId: 5,
  totalCost: "20.00",
  baseTotal: "20.00",
  currency: "USD",
  invoiceDate: "2026-06-10",
  voucherId: null,
  version: 1,
  confirmationAvailable: true,
  submissionAvailable: true,
  reversalAvailable: true,
  contents: [],
  ...fields,
});

/** `sacks` is the server's ledger: change it in a route to see the page read the new state. */
export async function openSacks(sacks: Intake[], options: RenderPageOptions = {}) {
  const page = renderSacks(sacks, options, false);
  await page.user.click(screen.getByRole("button", { name: "Sack Management" }));
  await screen.findByRole("dialog", { name: "Sack Management" });
  return page;
}
export async function openExternalDraft(sacks: Intake[], options: RenderPageOptions = {}) {
  const page = renderSacks(sacks, options, true);
  await screen.findByRole("button", { name: "Import sack / save draft" });
  await screen.findByRole("option", { name: SUPPLIER.legalName });
  await screen.findByRole("option", { name: RECEIVING.name });
  return page;
}
function renderSacks(sacks: Intake[], options: RenderPageOptions, external: boolean) {
  const page = renderPage(
    <WithFactory>{external ? <ExternalDraftFixture /> : <RetailSackManagementButton companyId={7} />}</WithFactory>,
    {
      role: "Owner",
      confirmHost: true,
      ...options,
      company: { ...RETAIL_COMPANY, ...options.company },
      api: (api) => {
        api.get(SACK, ({ params }) => sacks.find((row) => String(row.operationId) === params.id) ?? respond(404, {}));
        api.get(SACKS, () => ({ rows: sacks, nextOffset: null }));
        api.get(`${SACKS}/reservations`, []);
        api.get("/api/suppliers", [SUPPLIER]);
        api.get("/api/locations", [RECEIVING, { id: 6, code: "OLD", name: "Closed shop", active: false }]);
        options.api?.(api);
      },
    }
  );
  return page;
}

export async function openSack(page: RenderedPage, reference = "EXT-8") {
  await page.user.click(await screen.findByRole("button", { name: reference }));
  return screen.findByRole("heading", { name: "Sack details" });
}

export async function answer(page: RenderedPage, title: string, button: string) {
  const prompt = await screen.findByRole("alertdialog", { name: title });
  await page.user.click(within(prompt).getByRole("button", { name: button }));
  return prompt;
}
