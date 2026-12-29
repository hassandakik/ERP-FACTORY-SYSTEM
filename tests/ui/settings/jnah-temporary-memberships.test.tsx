import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { JnahTemporaryMembershipCard } from "@/pages/settings/users/JnahTemporaryMembershipCard";
import {
  readTemporaryMemberships,
  persistTemporaryMemberships,
  parseOwnRoles,
  type OwnRole,
} from "@/pages/settings/users/jnahTemporaryMembershipStore";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const actor = "test-user";
const PATH = "/api/auth/me/jnah-correction-memberships";
const POST = "/api/user-company-roles";
const initial: OwnRole[] = [
  { id: 100, userId: actor, companyId: 2, role: "Developer", companyActive: true },
  { id: 170, userId: actor, companyId: 17, role: "Developer", companyActive: true },
];
function open(roles: () => OwnRole[], options: RenderPageOptions = {}) {
  return renderPage(<JnahTemporaryMembershipCard />, {
    role: "Developer",
    user: { username: "dev" },
    company: { id: 2 },
    ...options,
    api: (api) => {
      api.get(PATH, roles);
      options.api?.(api);
    },
  });
}
async function confirm(page: ReturnType<typeof open>, action: "Add" | "Remove") {
  await page.user.click(
    await screen.findByRole("button", { name: new RegExp(`^${action} temporary Developer role$`, "i") })
  );
  await page.user.click(screen.getByRole("button", { name: "Confirm" }));
}

const legacyOriginals: OwnRole[] = [
  { id: 100, userId: actor, companyId: 1, role: "Developer", companyActive: true },
  { id: 101, userId: actor, companyId: 1, role: "Developer", companyActive: true },
];

describe("preserving historical original role rows", () => {
  it("accepts two distinct original Developer rows in the same non-target company", () => {
    expect(parseOwnRoles(legacyOriginals, actor)).toEqual(legacyOriginals);
  });
  it.each([
    ["repeated ID", [legacyOriginals[0], { ...legacyOriginals[1], id: 100 }]],
    ["repeated ID across companies", [legacyOriginals[0], { ...legacyOriginals[1], companyId: 2, id: 100 }]],
    ["conflicting role", [legacyOriginals[0], { ...legacyOriginals[1], role: "Owner" }]],
    ["conflicting activity", [legacyOriginals[0], { ...legacyOriginals[1], companyActive: false }]],
    ["duplicate Hassan Trading", legacyOriginals.map((role) => ({ ...role, companyId: 13 }))],
    ["duplicate Jnah", legacyOriginals.map((role) => ({ ...role, companyId: 17 }))],
  ] as const)("rejects %s instead of guessing which role to use", (_name, rows) => {
    expect(() => parseOwnRoles(rows, actor)).toThrow();
  });
  it("displays both protected original IDs and permits a missing exact-target grant without editing either", async () => {
    let roles = [...legacyOriginals];
    const added = { id: 131, userId: actor, companyId: 13, role: "Developer", companyActive: true };
    const page = open(() => roles, {
      api: (api) => {
        api.post(POST, () => {
          roles = [...roles, added];
          return respond(201, added);
        });
        api.delete(`${POST}/131`, () => {
          roles = roles.filter((role) => role.id !== 131);
          return respond(204);
        });
      },
    });
    expect(await screen.findByText(/#100 \(1, Developer\), #101 \(1, Developer\)/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove temporary Developer role" })).toBeNull();
    const add = screen.getAllByRole("button", { name: "Add temporary Developer role" });
    expect(add).toHaveLength(2);
    await page.user.click(add[0]);
    await page.user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText(/Temporary Developer role #131 created by this panel/)).toBeInTheDocument();
    expect(page.sent("POST", POST)).toEqual([{ userId: actor, companyId: 13, role: "Developer" }]);
    expect(readTemporaryMemberships(actor)).toEqual({ "13": 131 });
    expect(roles.slice(0, 2)).toEqual(legacyOriginals);
    const remove = screen.getAllByRole("button", { name: "Remove temporary Developer role" });
    expect(remove).toHaveLength(1);
    await confirm(page, "Remove");
    await waitFor(() => expect(page.api.callsTo("DELETE", `${POST}/131`)).toHaveLength(1));
    await waitFor(() => expect(readTemporaryMemberships(actor)).toEqual({}));
    expect(roles).toEqual(legacyOriginals);
    expect(page.api.callsTo("DELETE", `${POST}/100`)).toHaveLength(0);
    expect(page.api.callsTo("DELETE", `${POST}/101`)).toHaveLength(0);
  });
});

describe("self-only tracked Jnah temporary memberships", () => {
  it.each(["Admin", "Owner"] as const)("does not expose roles or reads to %s", async (role) => {
    const page = open(() => initial, { role });
    expect(screen.queryByTestId("jnah-temporary-memberships")).toBeNull();
    expect(page.api.callsTo("GET", PATH)).toHaveLength(0);
  });
  it("fails closed on denied role read", async () => {
    const page = open(() => initial, {
      company: { id: 13 },
      api: (api) => api.get(PATH, respond(404, { message: "User not found" })),
    });
    expect(await screen.findByText(/Your actual company roles could not be verified/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add temporary Developer role" })).toBeNull();
    expect(page.sent("POST", POST)).toEqual([]);
  });
  it("reports a zero-role account without enabling any temporary grant", async () => {
    const page = open(() => []);
    expect(await screen.findByText(/original Developer membership cannot be restored safely/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add temporary Developer role" })).toBeNull();
    expect(page.sent("POST", POST)).toEqual([]);
  });
  it("does not enable changes if the only original membership is inactive", async () => {
    const page = open(() => [{ ...initial[0], companyActive: false }]);
    expect(await screen.findByText(/original Developer membership cannot be restored safely/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add temporary Developer role" })).toBeNull();
    expect(page.writes()).toEqual([]);
  });
  it("hides the panel for other Developer accounts", async () => {
    const page = open(() => initial, { user: { username: "another-developer" } });
    expect(screen.queryByTestId("jnah-temporary-memberships")).toBeNull();
    expect(page.api.callsTo("GET", PATH)).toHaveLength(0);
  });
  it("records new role ID, protects existing roles, and removes exactly the recorded row after re-login", async () => {
    let roles = [...initial];
    const created = { id: 131, userId: actor, companyId: 13, role: "Developer", companyActive: true };
    const page = open(() => roles, {
      api: (api) =>
        api.post(POST, () => {
          roles = [...roles, created];
          return respond(201, created);
        }),
    });
    expect(await screen.findByText(/Existing Developer role #170; protected/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove temporary Developer role" })).toBeNull();
    await confirm(page, "Add");
    expect(await screen.findByText(/Temporary Developer role #131 created by this panel/)).toBeInTheDocument();
    expect(page.sent("POST", POST)).toEqual([{ userId: actor, companyId: 13, role: "Developer" }]);
    const markers = readTemporaryMemberships(actor);
    expect(markers).toEqual({ "13": 131 });
    page.unmount();
    // Harness clears storage during mount. A normal logout/re-login does not;
    // restore the exact stored record, representing the same browser after re-login.
    const after = open(() => roles, {
      api: (api) => {
        persistTemporaryMemberships(actor, markers ?? {});
        api.delete(`${POST}/131`, () => {
          roles = roles.filter((role) => role.id !== 131);
          return respond(204);
        });
      },
    });
    expect(await screen.findByText(/Temporary Developer role #131 created by this panel/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Remove temporary Developer role" })).toHaveLength(1);
    await confirm(after, "Remove");
    await waitFor(() => expect(after.api.callsTo("DELETE", `${POST}/131`)).toHaveLength(1));
    await waitFor(() => expect(readTemporaryMemberships(actor)).toEqual({}));
    expect(roles).toEqual(initial);
    expect(after.api.callsTo("DELETE", `${POST}/170`)).toHaveLength(0);
  });
  it("does not overwrite an assignment that appeared after the initial read", async () => {
    let roles = [...initial];
    const page = open(() => roles);
    await page.user.click(await screen.findByRole("button", { name: "Add temporary Developer role" }));
    roles = [...roles, { id: 130, userId: actor, companyId: 13, role: "Owner", companyActive: true }];
    await page.user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText(/An explicit role already exists/)).toBeInTheDocument();
    expect(page.sent("POST", POST)).toEqual([]);
  });
  it("does not remove an existing role if a stored temporary ID does not match it", async () => {
    const roles = [...initial, { id: 132, userId: actor, companyId: 13, role: "Developer", companyActive: true }];
    const page = open(() => roles, { api: () => persistTemporaryMemberships(actor, { "13": 131 }) });
    expect(await screen.findByText(/Existing Developer role #132; protected/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove temporary Developer role" })).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
