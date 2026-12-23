/** WhatsApp export credentials and recipients, and undoing stock item merges. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WhatsAppExportSection } from "@/pages/settings/WhatsAppExportSection";
import { MergeHistoryCard } from "@/pages/settings/datatoolstab/components/MergeHistoryCard";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

describe("WhatsApp export settings", () => {
  const SETTINGS = "/api/whatsapp/settings";
  const RECIPIENTS = "/api/whatsapp/recipients";
  const connected = { instanceId: "1101", apiToken: "••••••", enabled: false, hasCredentials: true };
  const daily = { id: 1, chatId: "111@g.us", name: "Daily Group", isGroup: true, active: true };
  const contact = { id: 2, chatId: "243900@c.us", name: "Accountant", isGroup: false, active: false };
  const refused = respond(400, { message: "Green API refused" });

  async function open(extra?: RenderPageOptions["api"], settings: object = connected) {
    const page = renderPage(<WhatsAppExportSection />, {
      confirmHost: true,
      api: (api) => {
        api.get(SETTINGS, settings);
        api.get(RECIPIENTS, [daily, contact]);
        extra?.(api);
      },
    });
    await page.user.click(screen.getByTestId("button-whatsapp-section-toggle"));
    await screen.findByTestId("input-wa-instance-id");
    return page;
  }

  it("keeps the saved Instance ID when only the token is replaced", async () => {
    const page = await open((api) => api.put(SETTINGS, {}));
    await waitFor(() => expect(screen.getByTestId("input-wa-instance-id")).toHaveValue("1101"));
    await page.user.type(screen.getByTestId("input-wa-api-token"), "new-token");
    await page.user.click(screen.getByTestId("button-wa-save-credentials"));
    expect(await screen.findByText("WhatsApp credentials saved")).toBeInTheDocument();
    expect(page.sent("PUT", SETTINGS)).toEqual([{ instanceId: "1101", apiToken: "new-token", enabled: false }]);
  });

  it("turns sending on without touching the credentials", async () => {
    const page = await open((api) => api.put(SETTINGS, {}));
    await waitFor(() => expect(screen.getByTestId("switch-wa-enabled")).toBeEnabled());
    await page.user.click(screen.getByTestId("switch-wa-enabled"));
    await waitFor(() =>
      expect(page.sent("PUT", SETTINGS)).toEqual([{ instanceId: "1101", apiToken: "••••••", enabled: true }])
    );
  });

  it("cannot be turned on or searched for groups before credentials exist", async () => {
    await open(undefined, { instanceId: "", apiToken: "", enabled: false, hasCredentials: false });
    expect(screen.getByTestId("switch-wa-enabled")).toBeDisabled();
    expect(screen.getByTestId("button-wa-fetch-groups")).toBeDisabled();
    expect(screen.queryByTestId("button-check-main-instance-state")).not.toBeInTheDocument();
  });

  it.each([
    ["authorized", "Authorized", null],
    ["sleepMode", "Sleeping", /instance is in sleep mode/],
    ["notAuthorized", "Not authorized", /session has expired/],
    ["yellowCard", "Warning", null],
    ["starting", "Unknown", null],
  ])("explains the connection state %s", async (state, label, advice) => {
    const page = await open((api) => api.get("/api/whatsapp/instance-state/main", { state }));
    await page.user.click(await screen.findByTestId("button-check-main-instance-state"));
    expect(await screen.findByText(label)).toBeInTheDocument();
    if (advice) expect(screen.getByText(advice)).toBeInTheDocument();
  });

  it("adds recipients by chat ID or from the connected groups", async () => {
    const page = await open((api) => {
      api.post(RECIPIENTS, {});
      api.get("/api/whatsapp/chats", [
        { id: "111@g.us", name: "Daily Group", type: "group" },
        { id: "222@g.us", name: "Drivers", type: "group" },
        { id: "9@c.us", name: "Somebody", type: "user" },
      ]);
    });
    const add = screen.getByTestId("button-wa-add-recipient");
    expect(add).toBeDisabled();
    await page.user.type(screen.getByTestId("input-wa-new-chat-id"), "243900111@c.us");
    await page.user.type(screen.getByTestId("input-wa-new-name"), "Owner");
    await page.user.click(add);
    expect(await screen.findByText("Recipient added")).toBeInTheDocument();
    expect(screen.getByTestId("input-wa-new-chat-id")).toHaveValue("");
    await page.user.click(screen.getByTestId("button-wa-fetch-groups"));
    expect(await screen.findByText(/^2 group\(s\) found/)).toBeInTheDocument();
    expect(screen.queryByTestId("button-add-group-111@g.us")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-add-group-222@g.us"));
    expect(await screen.findByText("Added from group list")).toBeInTheDocument();
    expect(page.sent("POST", RECIPIENTS)).toEqual([
      { chatId: "243900111@c.us", name: "Owner" },
      { chatId: "222@g.us", name: "Drivers" },
    ]);
  });

  it("pauses a recipient, and removes one only after confirmation", async () => {
    const page = await open((api) => {
      api.put(`${RECIPIENTS}/1`, {});
      api.delete(`${RECIPIENTS}/2`, {});
    });
    await page.user.click(await screen.findByTestId("switch-wa-recipient-1"));
    await waitFor(() => expect(page.sent("PUT", `${RECIPIENTS}/1`)).toEqual([{ active: false }]));
    for (const answer of ["Cancel", "Delete"]) {
      expect(page.api.callsTo("DELETE", `${RECIPIENTS}/2`)).toHaveLength(0);
      await page.user.click(screen.getByTestId("button-delete-wa-recipient-2"));
      await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: answer }));
    }
    expect(await screen.findByText("Recipient removed")).toBeInTheDocument();
  });

  it("shows the reason whenever the server refuses a change", async () => {
    const page = await open((api) => {
      api.put(SETTINGS, refused);
      api.post(RECIPIENTS, refused);
      api.put(`${RECIPIENTS}/1`, refused);
      api.delete(`${RECIPIENTS}/2`, refused);
      api.get("/api/whatsapp/chats", [{ id: "222@g.us", name: "Drivers", type: "group" }]);
    });
    const shows = async (title: string) => expect((await screen.findAllByText(title)).length).toBeGreaterThan(0);
    await page.user.click(await screen.findByTestId("switch-wa-recipient-1"));
    await shows("Update failed");
    await page.user.click(screen.getByTestId("button-wa-save-credentials"));
    await shows("Save failed");
    await page.user.click(screen.getByTestId("switch-wa-enabled"));
    await shows("Update failed");
    await page.user.click(screen.getByTestId("button-delete-wa-recipient-2"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await shows("Delete failed");
    await page.user.click(screen.getByTestId("button-wa-fetch-groups"));
    await page.user.click(await screen.findByTestId("button-add-group-222@g.us"));
    await shows("Save failed");
    await page.user.type(screen.getByTestId("input-wa-new-chat-id"), "5@c.us");
    await page.user.click(screen.getByTestId("button-wa-add-recipient"));
    await waitFor(() => expect(page.sent("POST", RECIPIENTS)).toHaveLength(2));
    expect(screen.getByTestId("input-wa-new-chat-id")).toHaveValue("5@c.us");
  });

  it("retries a failed recipient list", async () => {
    let failing = true;
    const page = await open((api) => api.get(RECIPIENTS, () => (failing ? respond(500, { message: "down" }) : [])));
    const retry = await screen.findByRole("button", { name: "Try again" });
    failing = false;
    await page.user.click(retry);
    expect(await screen.findByText("No recipients yet.")).toBeInTheDocument();
  });
});

describe("Merge history", () => {
  const LOGS = "/api/stock-items/merge-logs";
  const merge = {
    id: 5,
    keptItemId: 1,
    keptItemName: "Blue Bale",
    keptItemCode: "BB",
    mergedItemId: 2,
    mergedItemName: "Blue Bale Old",
    mergedItemCode: "BBO",
    mergedAt: "2026-12-10T10:00:00Z",
  };
  const historical = {
    ...merge,
    id: null,
    mergedItemId: 3,
    mergedItemName: "Red Bale Old",
    mergedAt: "2026-12-15T10:00:00Z",
    source: "historical",
  };
  const open = (embedded: boolean, logs: object[], older: object[], extra?: RenderPageOptions["api"]) =>
    renderPage(<MergeHistoryCard embedded={embedded} />, {
      api: (api) => {
        api.get(LOGS, logs);
        api.get(`${LOGS}/historical`, older);
        extra?.(api);
      },
    });

  it.each([true, false])(
    "unmerges after confirmation, and stays open when refused (embedded: %s)",
    async (embedded) => {
      let refuse = true;
      const page = open(embedded, [merge], [historical], (api) =>
        api.post(`${LOGS}/5/unmerge`, () =>
          refuse ? respond(409, { message: "Stock already sold" }) : { message: "Blue Bale Old is back" }
        )
      );
      await screen.findByTestId("row-merge-log-5");
      expect(screen.getAllByRole("row")[1]).toHaveTextContent("Red Bale Old");
      await page.user.click(screen.getByTestId("button-unmerge-5"));
      await page.user.click(await screen.findByTestId("button-unmerge-cancel"));
      expect(page.writes()).toEqual([]);
      await page.user.click(screen.getByTestId("button-unmerge-5"));
      await page.user.click(await screen.findByTestId("button-unmerge-confirm"));
      expect(await screen.findByText(/Stock already sold/)).toBeInTheDocument();
      refuse = false;
      if (!screen.queryByTestId("button-unmerge-confirm")) {
        await page.user.click(screen.getByTestId("button-unmerge-5"));
      }
      await page.user.click(await screen.findByTestId("button-unmerge-confirm"));
      expect(await screen.findByText("Unmerge complete")).toBeInTheDocument();
    }
  );

  it.each([true, false])("restores an older merge with zero stock (embedded: %s)", async (embedded) => {
    let refuse = true;
    const page = open(embedded, [], [historical], (api) =>
      api.post(`${LOGS}/historical-restore`, () =>
        refuse ? respond(400, { message: "Code already used" }) : { message: "Restored" }
      )
    );
    expect(await screen.findByText(/no snapshot is available/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-hist-restore-3"));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("cannot be restored automatically");
    await page.user.click(screen.getByTestId("button-hist-restore-cancel"));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-hist-restore-3"));
    await page.user.click(await screen.findByTestId("button-hist-restore-confirm"));
    expect(await screen.findByText(/Code already used/)).toBeInTheDocument();
    refuse = false;
    if (!screen.queryByTestId("button-hist-restore-confirm")) {
      await page.user.click(screen.getByTestId("button-hist-restore-3"));
    }
    await page.user.click(await screen.findByTestId("button-hist-restore-confirm"));
    expect(await screen.findByText("Item restored")).toBeInTheDocument();
    expect(page.sent("POST", `${LOGS}/historical-restore`)[1]).toEqual({ mergedItemId: 3, keptItemId: 1 });
  });

  it("retries a failed load", async () => {
    let failing = true;
    const page = open(false, [], [], (api) => api.get(LOGS, () => (failing ? respond(500, { message: "down" }) : [])));
    const retry = await screen.findByRole("button", { name: "Try again" });
    failing = false;
    await page.user.click(retry);
    expect(await screen.findByText("No merges recorded for this company yet.")).toBeInTheDocument();
  });
});
