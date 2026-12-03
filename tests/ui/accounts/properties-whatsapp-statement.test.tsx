/**
 * Properties ledger: sending an account statement PDF to WhatsApp now, or on a
 * schedule. Checks the recipient picker, the saved schedule, the one-click
 * "Save & Send Now" (which saves the recipient first) and delivery history.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { PropertiesWhatsAppStatement } from "@/pages/accounts/PropertiesWhatsAppStatement";

const ENDPOINT = "/api/properties/accounts/12/whatsapp-statement";
const SAVED = {
  chatId: "",
  enabled: false,
  frequency: "monthly",
  sendTime: "09:00",
  dayOfWeek: 1,
  dayOfMonth: 1,
  timezone: "Asia/Beirut",
  periodMode: "previous_month",
};
const CHATS = [
  { id: "120363@g.us", name: "Tenants Board", type: "group" },
  { id: "96170111222@c.us", name: "Rami Haddad", type: "person" },
];

async function open(api?: RenderPageOptions["api"]) {
  const page = renderPage(
    <PropertiesWhatsAppStatement accountId={12} accountName="Shop 4 rent" fromDate="2026-11-01" toDate="2026-11-30" />,
    {
      appMode: "properties" as never,
      api: (a) => {
        a.get(ENDPOINT, SAVED);
        a.get(`${ENDPOINT}/history`, []);
        a.get("/api/whatsapp/chats/pos", CHATS);
        a.put(ENDPOINT, ({ body }: { body: unknown }) => body);
        api?.(a);
      },
    }
  );
  await page.user.click(screen.getByTestId("properties-account-whatsapp-statement"));
  const dialog = await screen.findByRole("dialog", { name: /WhatsApp Account Statements/ });
  return { page, dialog };
}

describe("Properties WhatsApp statement", () => {
  it("cannot save or send until a recipient is chosen", async () => {
    const { page, dialog } = await open();
    expect(await within(dialog).findByText("Tenants Board")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save settings" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: /Save & Send Now/ })).toBeDisabled();
    expect(within(dialog).getByText(/Selected: No recipient selected\./)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("filters chats to groups or people and by search", async () => {
    const { page, dialog } = await open();
    await within(dialog).findByText("Tenants Board");
    await page.user.click(within(dialog).getByRole("button", { name: "People" }));
    expect(within(dialog).queryByText("Tenants Board")).toBeNull();
    await page.user.click(within(dialog).getByRole("button", { name: "Groups" }));
    expect(within(dialog).queryByText("Rami Haddad")).toBeNull();
    await page.user.click(within(dialog).getByRole("button", { name: "All chats" }));
    await page.user.type(within(dialog).getByPlaceholderText("Search connected WhatsApp chats"), "zzz");
    expect(within(dialog).getByText("No matching chats. Enter a phone number below.")).toBeInTheDocument();
  });

  it("saves a weekly schedule for a group", async () => {
    const { page, dialog } = await open();
    await page.user.click(await within(dialog).findByRole("button", { name: /Tenants Board/ }));
    await page.user.click(within(dialog).getByLabelText(/Send automatically on a schedule/));
    await page.user.click(within(dialog).getByRole("combobox", { name: "Frequency" }));
    await page.user.click(await screen.findByRole("option", { name: "Every week" }));
    await page.user.click(within(dialog).getByRole("combobox", { name: "Day of week" }));
    await page.user.click(await screen.findByRole("option", { name: "Friday" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Save settings" }));
    await waitFor(() =>
      expect(page.sent("PUT", ENDPOINT)).toEqual([
        { ...SAVED, chatId: "120363@g.us", enabled: true, frequency: "weekly", dayOfWeek: 5 },
      ])
    );
    expect(await screen.findByText("Properties WhatsApp settings saved")).toBeInTheDocument();
  });

  it("saves a typed phone number, then sends the open period's statement", async () => {
    const { page, dialog } = await open((a) => a.post(`${ENDPOINT}/send`, { status: "accepted" }));
    await page.user.type(within(dialog).getByLabelText(/Or add a person's phone number/), "+96170123456");
    expect(within(dialog).getByText(/Selected: \+96170123456\./)).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: /Save & Send Now/ }));
    await waitFor(() => expect(page.sent("POST", `${ENDPOINT}/send`)).toHaveLength(1));
    expect(page.sent("PUT", ENDPOINT)).toEqual([{ ...SAVED, chatId: "+96170123456" }]);
    const send = page.sent("POST", `${ENDPOINT}/send`)[0] as Record<string, unknown>;
    expect(send).toMatchObject({ startDate: "2026-11-01", endDate: "2026-11-30" });
    expect(send.requestId).toEqual(expect.any(String));
    expect(await screen.findByText("WhatsApp accepted the statement PDF")).toBeInTheDocument();
  });

  it("reports a send WhatsApp did not confirm", async () => {
    const { page, dialog } = await open((a) =>
      a.post(`${ENDPOINT}/send`, respond(502, { message: "WhatsApp instance offline" }))
    );
    await page.user.click(await within(dialog).findByRole("button", { name: /Rami Haddad/ }));
    await page.user.click(within(dialog).getByRole("button", { name: /Save & Send Now/ }));
    expect(await screen.findByText("Statement not confirmed")).toBeInTheDocument();
    expect(screen.getByText("WhatsApp instance offline")).toBeInTheDocument();
  });

  it("reports a settings save the server refused", async () => {
    const { page, dialog } = await open((a) => a.put(ENDPOINT, respond(400, { message: "Invalid time zone" })));
    await page.user.click(await within(dialog).findByRole("button", { name: /Rami Haddad/ }));
    await page.user.click(within(dialog).getByRole("button", { name: "Save settings" }));
    expect(await screen.findByText("Could not save WhatsApp settings")).toBeInTheDocument();
  });

  it("shows the saved settings and recent deliveries", async () => {
    const { dialog } = await open((a) => {
      a.get(ENDPOINT, { ...SAVED, chatId: "96170111222@c.us", enabled: true, dayOfMonth: 5 });
      a.get(`${ENDPOINT}/history`, [
        {
          mode: "scheduled",
          chat_id: "x",
          from_date: null,
          to_date: null,
          status: "accepted",
          error: null,
          created_at: "2026-11-05T06:00:00Z",
        },
        {
          mode: "manual",
          chat_id: "x",
          from_date: null,
          to_date: null,
          status: "failed",
          error: "Timeout",
          created_at: "2026-11-02T06:00:00Z",
        },
      ]);
    });
    expect(await within(dialog).findByText(/Selected: Rami Haddad\./)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Send automatically on a schedule/)).toBeChecked();
    expect(within(dialog).getByRole("combobox", { name: "Day of month" })).toHaveTextContent("5");
    expect(within(dialog).getByText("Accepted by WhatsApp")).toBeInTheDocument();
    expect(within(dialog).getByText("failed")).toHaveAttribute("title", "Timeout");
  });

  it("shows a settings load error", async () => {
    const { dialog } = await open((a) => a.get(ENDPOINT, respond(403, { message: "Properties access required" })));
    expect(await within(dialog).findByText("Properties access required")).toBeInTheDocument();
  });
});
