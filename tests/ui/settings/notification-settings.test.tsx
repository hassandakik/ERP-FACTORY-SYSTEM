/** Who is notified about each event. Every save replaces an event's whole list of people. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import NotificationSettings from "@/pages/notification-settings/NotificationSettings";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const RULES = "/api/notification-rules";
const rule = (id: number, recipientUserId: string) => ({
  id,
  eventType: "LOADING_STARTED",
  recipientUserId,
  isEnabled: true,
});

function open(options: RenderPageOptions = {}) {
  return renderPage(<NotificationSettings />, {
    ...options,
    api: (api) => {
      api.get(RULES, [rule(1, "u1"), rule(2, "gone")]);
      api.get("/api/notification-users", [
        { id: "u1", username: "maya" },
        { id: "u2", username: "omar" },
        { id: "u3", username: "omayma" },
      ]);
      options.api?.(api);
    },
  });
}
const event = async () => within(await screen.findByTestId("card-event-LOADING_STARTED"));

describe("notification settings", () => {
  it("adds people one after another without losing anyone", async () => {
    let saved = ["u1"];
    const page = open({
      api: (api) => {
        api.get(RULES, () => saved.map((user, index) => rule(index, user)));
        api.put(RULES, (request) => {
          saved = (request.body as { recipientUserIds: string[] }).recipientUserIds;
          return {};
        });
      },
    });
    const card = await event();
    const search = card.getByRole("searchbox", { name: "Search user to add…" });
    await page.user.type(search, "om");
    expect(card.queryByTestId("option-user-u1")).toBeNull();
    await page.user.click(card.getByTestId("option-user-u2"));
    expect(await card.findByText("2 users")).toBeInTheDocument();
    await waitFor(() => expect(search).toBeEnabled());
    await page.user.type(search, "omay{Enter}");
    await waitFor(() => expect(saved).toEqual(["u1", "u2", "u3"]));
    expect(await card.findByText("3 users")).toBeInTheDocument();
    expect(card.queryByRole("searchbox")).toBeNull();
  });

  it("removes someone, even an account that no longer exists, and reports a refusal", async () => {
    let answer: object = respond(403, { message: "Admins only" });
    const page = open({ api: (api) => api.put(RULES, () => answer) });
    const card = await event();
    await page.user.click(card.getByRole("button", { name: "Remove gone" }));
    expect(await screen.findByText(/Admins only/)).toBeInTheDocument();
    answer = {};
    await page.user.click(card.getByRole("button", { name: "Remove gone" }));
    await waitFor(() => expect(page.sent("PUT", RULES)).toHaveLength(2));
    expect(page.sent("PUT", RULES)[1]).toEqual({ eventType: "LOADING_STARTED", recipientUserIds: ["u1"] });
  });

  it("closes the suggestions on Escape or a click elsewhere, and adds the only match", async () => {
    const page = open({ api: (api) => api.put(RULES, {}) });
    const card = await event();
    const search = card.getByRole("searchbox");
    await page.user.type(search, "om");
    await page.user.click(screen.getByText("Notification Settings"));
    expect(card.queryByTestId("option-user-u2")).toBeNull();
    await page.user.type(search, "a{Escape}");
    expect(search).toHaveValue("");
    expect(card.getByTestId("button-add-user-LOADING_STARTED")).toBeDisabled();
    await page.user.type(search, "omar");
    await page.user.click(card.getByTestId("button-add-user-LOADING_STARTED"));
    await waitFor(() =>
      expect(page.sent("PUT", RULES)).toEqual([
        { eventType: "LOADING_STARTED", recipientUserIds: ["u1", "gone", "u2"] },
      ])
    );
  });

  it("does not offer empty lists when the saved ones cannot be read", async () => {
    let answer: object = respond(500, {});
    const page = open({ api: (api) => api.get(RULES, () => answer) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByTestId("card-event-LOADING_STARTED")).toBeNull();
    answer = [];
    await page.user.click(retry);
    expect((await event()).getByText("No recipients — nobody will be notified.")).toBeInTheDocument();
  });
});
