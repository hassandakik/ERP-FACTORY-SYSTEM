/**
 * Intel Settings owns the Attendance WhatsApp group, rendered: the saved group
 * is shown, Change opens the WhatsApp group picker, and Save stores the chosen
 * group in the attendance settings scope the Attendance page sends to.
 */
import React from "react";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "./helpers";
import { FACTORY_MY_ACCESS_URL, factoryFullAccess, pageState, resetPageState, stubFetchRoutes } from "./pageMocks";

const sent = vi.hoisted(() => ({ calls: [] as Array<{ method: string; url: string; body?: unknown }> }));

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);
vi.mock("@/lib/factoryApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/factoryApi")>()),
  factoryApiRequest: vi.fn(async (method: string, url: string, body?: unknown) => {
    sent.calls.push({ method, url, body });
    const payload =
      url === "/api/factory/settings?scope=attendance"
        ? { attendanceWhatsappGroupId: "g1@g.us" }
        : url === "/api/whatsapp/chats"
          ? [
              { id: "g1@g.us", name: "Floor team" },
              { id: "g2@g.us", name: "Attendance desk" },
            ]
          : {};
    return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
  }),
}));

beforeEach(() => {
  resetPageState();
  pageState.appMode = "factory";
  pageState.companyType = "factory";
  stubFetchRoutes();
  sent.calls.length = 0;
});
afterEach(() => cleanup());

describe("Intel Settings Attendance WhatsApp group", () => {
  it("shows the saved group, picks another and saves it for the Attendance page", async () => {
    const user = userEvent.setup();
    const { default: FactorySettings } = await import("@/pages/factory/factorysettings/FactorySettings");
    renderWithProviders(<FactorySettings />, { seedQueries: [[[FACTORY_MY_ACCESS_URL, 1], factoryFullAccess()]] });

    expect(await screen.findByTestId("text-attendance-wa-group")).toHaveTextContent("g1@g.us");
    await user.click(screen.getByTestId("button-change-attendance-wa-group"));
    await user.click(await screen.findByTestId("option-attendance-wa-chat-g2@g.us"));
    await user.click(screen.getByTestId("button-save-attendance-wa-group"));

    await waitFor(() => expect(sent.calls.some((call) => call.method === "PUT")).toBe(true));
    expect(sent.calls.find((call) => call.method === "PUT")).toMatchObject({
      url: "/api/factory/settings?scope=attendance",
      body: { attendanceWhatsappGroupId: "g2@g.us" },
    });
  });
});
