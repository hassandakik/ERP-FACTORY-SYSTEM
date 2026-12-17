/**
 * Contract for the shared page harness: each session option reaches the screen
 * through the same hook the app's pages read it from.
 */
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation as useRouterLocation, useParams, useSearch } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useLocation } from "@/contexts/LocationContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useApplicationLanguageCode } from "@/contexts/ApplicationLanguageContext";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCan } from "@/hooks/useCan";
import { apiRequest } from "@/lib/queryClient";
import { renderPage, respond } from "./pageHarness";

function Probe() {
  const { selectedCompany } = useCompany();
  const { selectedLocation } = useLocation();
  const { selectedCurrency, formatAmount } = useCurrencyContext();
  const language = useApplicationLanguageCode();
  const mode = useAppMode();
  const params = useParams<{ id?: string }>();
  const search = useSearch();
  const [, navigate] = useRouterLocation();
  const can = useCan("erp.sales", "create", { legacyAllowed: true, featureKey: "pos" });
  const items = useQuery<Array<{ id: number; name: string }>>({ queryKey: ["/api/items"] });
  const save = useMutation({ mutationFn: (name: string) => apiRequest("POST", "/api/items", { name }) });
  return (
    <main>
      <h1>Probe</h1>
      <dl>
        <dt>Company</dt>
        <dd data-testid="company">{`${selectedCompany?.name}/${selectedCompany?.role}`}</dd>
        <dt>Location</dt>
        <dd data-testid="location">{selectedLocation?.name ?? "all"}</dd>
        <dt>Currency</dt>
        <dd data-testid="currency">{`${selectedCurrency} ${formatAmount(10)}`}</dd>
        <dt>Language</dt>
        <dd data-testid="language">{language}</dd>
        <dt>Mode</dt>
        <dd data-testid="mode">{mode}</dd>
        <dt>Route</dt>
        <dd data-testid="route">{`${params.id ?? "-"}?${search}`}</dd>
        <dt>Can sell</dt>
        <dd data-testid="can">{can.pending ? "pending" : String(can.allowed)}</dd>
      </dl>
      {items.isError ? <p role="alert">Items failed</p> : null}
      <ul aria-label="Items">
        {(items.data ?? []).map((item) => (
          <li key={item.id}>{item.name}</li>
        ))}
      </ul>
      <button type="button" onClick={() => save.mutate("Bolt")}>
        Save
      </button>
      <button type="button" onClick={() => navigate("/done")}>
        Finish
      </button>
    </main>
  );
}

describe("renderPage", () => {
  it("mounts with the default Admin session, English, USD and all locations", async () => {
    const page = renderPage(<Probe />, { api: (api) => api.get("/api/items", [{ id: 1, name: "Nut" }]) });
    expect(await screen.findByText("Nut")).toBeInTheDocument();
    expect(screen.getByTestId("company")).toHaveTextContent("Test Co/Admin");
    expect(screen.getByTestId("location")).toHaveTextContent("all");
    expect(screen.getByTestId("currency")).toHaveTextContent("USD $ 10");
    expect(screen.getByTestId("language")).toHaveTextContent("en");
    expect(screen.getByTestId("mode")).toHaveTextContent("erp");
    expect(screen.getByTestId("can")).toHaveTextContent("true");
    expect(page.writes()).toEqual([]);
  });

  it("applies role, permissions, location, language, currency, mode and route", async () => {
    renderPage(<Probe />, {
      role: "Normal User",
      permissions: { pos: false },
      location: { id: 7, name: "Depot" },
      language: "fr",
      currency: { base: "USD", display: "CFA", rate: 600, selected: "CFA" },
      appMode: "factory",
      route: "/things/42?tab=open",
      path: "/things/:id",
    });
    expect(screen.getByTestId("company")).toHaveTextContent("Test Co/Normal User");
    expect(screen.getByTestId("location")).toHaveTextContent("Depot");
    expect(screen.getByTestId("language")).toHaveTextContent("fr");
    expect(screen.getByTestId("mode")).toHaveTextContent("factory");
    expect(screen.getByTestId("route")).toHaveTextContent("42?tab=open");
    await waitFor(() => expect(screen.getByTestId("currency")).toHaveTextContent(/^CFA .*6[\s,.\u202f]?000/));
    expect(screen.getByTestId("can")).toHaveTextContent("false");
  });

  it("records the exact request a write sends and where the page navigates", async () => {
    const page = renderPage(<Probe />, { api: (api) => api.post("/api/items", respond(201, { id: 2 })) });
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(page.sent("POST", "/api/items")).toEqual([{ name: "Bolt" }]));
    const [call] = page.api.callsTo("POST", "/api/items");
    expect(call.headers.get("X-Expected-Company-Id")).toBe("1");
    await page.user.click(screen.getByRole("button", { name: "Finish" }));
    expect(page.path()).toBe("/done");
  });

  it("surfaces API errors to the screen", async () => {
    renderPage(<Probe />, { api: (api) => api.get("/api/items", respond(500, { message: "boom" })) });
    expect(await screen.findByRole("alert")).toHaveTextContent("Items failed");
  });

  it("lets a test move the active location after mount", async () => {
    const page = renderPage(<Probe />);
    page.setLocation({ id: 3, name: "Annex" });
    expect(await screen.findByText("Annex")).toBeInTheDocument();
  });
});

describe("renderPage accessibility scan", () => {
  // The scan runs in afterEach, so a violation fails the test that rendered it.
  it.fails("fails a test whose screen has an axe violation", () => {
    renderPage(<img src="/logo.png" />);
  });

  it("accepts a documented rule exception", () => {
    renderPage(<img src="/logo.png" />, { axe: { disableRules: ["image-alt"], reason: "harness self-test" } });
  });
});
