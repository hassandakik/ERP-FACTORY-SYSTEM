/**
 * Old `/vouchers/:id/edit` links: they look the voucher up and replace
 * themselves with the editor Daybook's Edit opens, or the read-only voucher.
 */
import React from "react";
import { Route, Switch } from "wouter";
import { waitFor } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import LegacyVoucherEditRedirect from "@/pages/daybook/LegacyVoucherEditRedirect";

function open(route: string, api?: RenderPageOptions["api"]) {
  return renderPage(
    <Switch>
      <Route path="/vouchers/:id/edit" component={LegacyVoucherEditRedirect} />
      <Route path="/factory/vouchers/:id/edit" component={LegacyVoucherEditRedirect} />
    </Switch>,
    { route, api }
  );
}

describe("Legacy voucher edit links", () => {
  it("send a payment to the Payment tab of the Vouchers editor", async () => {
    const view = open("/vouchers/12/edit", (api) => api.get("/api/vouchers/12", { id: 12, voucherType: "Payment" }));
    await waitFor(() => expect(view.path()).toBe("/vouchers?edit=12&tab=payment&from=daybook"));
    expect(view.writes()).toEqual([]);
  });

  it("send a purchase to its container when it has one", async () => {
    const view = open("/vouchers/30/edit", (api) => {
      api.get("/api/vouchers/30", { id: 30, voucherType: "Purchase" });
      api.get("/api/vouchers/30/view-entries", { entries: [], purchaseOrder: { containerId: 88 } });
    });
    await waitFor(() => expect(view.path()).toBe("/containers/88"));
  });

  it("open a purchase without a container read-only", async () => {
    const view = open("/vouchers/31/edit", (api) => {
      api.get("/api/vouchers/31", { id: 31, voucherType: "Purchase" });
      api.get("/api/vouchers/31/view-entries", []);
    });
    await waitFor(() => expect(view.path()).toBe("/voucher-detail/31"));
  });

  it("keep Factory links inside Factory", async () => {
    const view = open("/factory/vouchers/40/edit", (api) =>
      api.get("/api/vouchers/40", { id: 40, voucherType: "Sales" })
    );
    await waitFor(() => expect(view.path()).toBe("/factory/voucher-detail/40"));
  });

  it("fall back to the read-only voucher when it cannot be looked up", async () => {
    const view = open("/vouchers/50/edit", (api) =>
      api.get("/api/vouchers/50", respond(404, { message: "Not found" }))
    );
    await waitFor(() => expect(view.path()).toBe("/voucher-detail/50"));
  });

  it("send a malformed id back to the voucher list", async () => {
    const view = open("/vouchers/abc/edit");
    await waitFor(() => expect(view.path()).toBe("/vouchers"));
    expect(view.api.calls).toEqual([]);
  });
});
