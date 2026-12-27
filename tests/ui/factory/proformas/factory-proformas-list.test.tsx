/**
 * Factory Proformas list: pick a customer, see the active-proforma overview,
 * each card's summary figures, and the lines of an expanded card with their totals.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../../pageHarness";
import {
  BETA,
  OLD,
  SUMMARY_URL,
  SUMMER,
  WINTER,
  card,
  chooseOption,
  expand,
  openProformas,
  within,
} from "./factoryProformasPage";

describe("Factory proformas list", () => {
  it("asks for a customer first and loads nothing until one is picked", async () => {
    const page = openProformas({ customerId: null });
    expect(await screen.findByText("No customer selected")).toBeInTheDocument();
    expect(page.api.callsTo("GET", SUMMARY_URL)).toHaveLength(0);

    await chooseOption(page, screen.getByTestId("select-customer"), BETA.legalName);
    await screen.findByTestId("card-proforma-11");
    expect(page.api.callsTo("GET", SUMMARY_URL)[0].url).toBe(
      `/api/factory/customer-proformas?customerId=${BETA.id}&profile=summary`
    );
  });

  it("totals the active proformas in the overview, leaving inactive ones out", async () => {
    openProformas();
    const overview = await screen.findByLabelText("Active proforma overview");
    await waitFor(() => expect(within(overview).getByText("Total Lines").previousSibling).toHaveTextContent("3"));
    expect(within(overview).getByText("Total Bales").previousSibling).toHaveTextContent("17");
    expect(within(overview).getByText("Total Weight").previousSibling).toHaveTextContent("972 kg");
    expect(within(overview).getByText("Total Amount").previousSibling).toHaveTextContent("$ 977.50");
  });

  it("shows each card's summary figures and hides inactive cards until asked", async () => {
    const page = openProformas();
    await screen.findByTestId("card-proforma-11");
    expect(screen.getByTestId("badge-lines-count-11")).toHaveTextContent("2 lines");
    expect(screen.getByTestId("text-total-qty-11")).toHaveTextContent("14 bales");
    expect(screen.getByTestId("text-total-weight-11")).toHaveTextContent("822 kg");
    expect(screen.getByTestId("text-total-amount-11")).toHaveTextContent("$ 857.50");
    expect(screen.getByTestId("badge-proforma-destination-11")).toHaveTextContent("Destination: MALI");
    expect(screen.getByTestId("badge-proforma-destination-12")).toHaveTextContent("Destination not linked");
    expect(screen.getByTestId("text-proforma-date-11")).toHaveTextContent("Created Mar 1, 2026");
    expect(screen.getByTestId("text-proforma-date-12")).toHaveTextContent("Edited Apr 15, 2026");
    expect(screen.queryByTestId("card-proforma-13")).toBeNull();

    await page.user.click(screen.getByRole("button", { name: "Show inactive (1)" }));
    expect(card(OLD.id)).toHaveTextContent("Old Pricing");
    expect(screen.queryByTestId("badge-active-13")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Hide inactive (1)" }));
    expect(screen.queryByTestId("card-proforma-13")).toBeNull();
  });

  it("filters cards by name and says how many match", async () => {
    const page = openProformas();
    await screen.findByTestId("card-proforma-11");
    await page.user.type(screen.getByTestId("input-proforma-search"), "winter");
    expect(screen.getByText('1 proforma matching "winter"')).toBeInTheDocument();
    expect(screen.queryByTestId("card-proforma-11")).toBeNull();
    expect(card(WINTER.id)).toBeInTheDocument();

    await page.user.clear(screen.getByTestId("input-proforma-search"));
    await page.user.type(screen.getByTestId("input-proforma-search"), "spring");
    expect(screen.getByText('No proformas match "spring"')).toBeInTheDocument();
  });

  it("finds a proforma by its code, showing the card the count refers to", async () => {
    const page = openProformas({ proformas: [{ ...SUMMER, code: "PF-0099" }, WINTER] });
    await screen.findByTestId("card-proforma-11");
    await page.user.type(screen.getByTestId("input-proforma-search"), "PF-0099");
    expect(screen.getByText('1 proforma matching "PF-0099"')).toBeInTheDocument();
    expect(card(SUMMER.id)).toBeInTheDocument();
    expect(screen.queryByTestId("card-proforma-12")).toBeNull();
  });

  it("expands a card to load its lines and computes line and grand totals", async () => {
    const page = openProformas();
    const summer = await expand(page, SUMMER.id);
    const row1 = await within(summer).findByTestId("row-line-101");
    expect(page.api.callsTo("GET", "/api/factory/customer-proformas/11")).toHaveLength(1);

    expect(within(row1).getByTestId("text-quantity-101")).toHaveTextContent("10");
    expect(within(row1).getByTestId("text-kg-bale-101")).toHaveTextContent("50");
    expect(within(row1).getByTestId("text-total-kg-101")).toHaveTextContent("500");
    expect(within(row1).getByTestId("text-price-101")).toHaveTextContent("$ 45.50");
    // Per-kg line: 80.5 kg × 1.25 = 100.625 per bale.
    expect(screen.getByTestId("text-kg-bale-102")).toHaveTextContent("80.50");
    expect(screen.getByTestId("text-total-kg-102")).toHaveTextContent("322");
    expect(screen.getByTestId("text-price-102")).toHaveTextContent("$ 100.63$1.25/kg");

    const totals = screen.getAllByTestId("text-total-amount-11");
    expect(totals.map((el) => el.textContent)).toEqual(["$ 857.50", "$ 857.50"]);
    expect(screen.getAllByTestId("text-total-weight-11")[1]).toHaveTextContent("822.0 kg");
    expect(screen.getAllByTestId("text-total-qty-11")[1]).toHaveTextContent("14");

    await page.user.click(screen.getByTestId("button-expand-proforma-11"));
    expect(screen.queryByTestId("row-line-101")).toBeNull();
  });

  it("expands and collapses every visible card at once", async () => {
    const page = openProformas({ detail: { [WINTER.id]: { ...WINTER, lines: [] } } });
    await screen.findByTestId("card-proforma-11");
    await page.user.click(screen.getByRole("button", { name: "Expand all" }));
    expect(await screen.findByTestId("text-no-lines-12")).toHaveTextContent("No price lines yet");
    expect(await screen.findByTestId("row-line-101")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(screen.queryByTestId("row-line-101")).toBeNull();
  });

  it("opens the card named in the link already expanded", async () => {
    openProformas({ expandProformaId: SUMMER.id });
    expect(await screen.findByTestId("row-line-101")).toBeInTheDocument();
  });

  it("offers a retry when a card's lines fail to load", async () => {
    const page = openProformas({
      api: (api) => api.get("/api/factory/customer-proformas/11", respond(500, { message: "down" })),
    });
    await expand(page, SUMMER.id);
    expect(await screen.findByText("Could not load proforma items.")).toBeInTheDocument();
    page.api.get("/api/factory/customer-proformas/11", { ...SUMMER, lines: [] });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("text-no-lines-11")).toBeInTheDocument();
  });

  it("says when the customer has no proformas yet and offers to create one", async () => {
    const page = openProformas({ proformas: [] });
    expect(await screen.findByText("No proformas yet")).toBeInTheDocument();
    await page.user.click(
      within(screen.getByTestId("text-no-proformas")).getByRole("button", { name: "New Proforma" })
    );
    expect(await screen.findByRole("dialog", { name: "Create New Proforma" })).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("hides prices when the user may not see proforma prices", async () => {
    const page = openProformas({
      factoryAccess: { companyId: 1, hasFactoryAccess: true, hiddenCostFields: ["hide_proforma_price"] },
    });
    await expand(page, SUMMER.id);
    await screen.findByTestId("row-line-101");
    expect(screen.queryByTestId("text-price-101")).toBeNull();
    expect(screen.queryByText("Total Amount")).toBeNull();
    expect(screen.queryByTestId("text-total-amount-11")).toBeNull();
  });
});
