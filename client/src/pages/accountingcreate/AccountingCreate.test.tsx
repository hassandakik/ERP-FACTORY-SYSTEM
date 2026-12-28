import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { Route, Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import AccountingCreate from "./AccountingCreate";

it("sends the retired ERP Create page to Accounts", () => {
  const location = memoryLocation({ path: "/create", record: true });
  const view = render(
    <Router hook={location.hook}>
      <Route path="/create" component={AccountingCreate} />
    </Router>
  );
  expect(location.history).toEqual(["/accounts"]);
  expect(view.container.textContent).toBe("");
});
