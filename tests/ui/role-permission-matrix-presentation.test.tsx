import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RolePermissionMatrixTable } from "@/pages/settings/RolePermissionMatrixTable";
import { matrixActions, ruleKey } from "@/pages/settings/rolePermissionMatrixModel";
import type { AccessDecision, AccessControlResource } from "@shared/accessControlV2";
import type { RoleRuleKey } from "@/pages/settings/rolePermissionMatrixModel";

import { emulateViewport } from "./viewport";

/** Phone (390px) or desktop (1280px) viewport for useErpPhoneLayout. */
function setPhoneViewport(phone: boolean) {
  emulateViewport(phone ? 390 : 1280);
}

afterEach(cleanup);

const resources: AccessControlResource[] = ["erp.vouchers", "system.users"];
const saved = new Map<RoleRuleKey, AccessDecision>();
const draft = new Map<RoleRuleKey, AccessDecision>([[ruleKey("erp.vouchers", "view"), "allow"]]);

describe("Role permission matrix presentation", () => {
  it.each([false, true])("preserves decision constraints and emits the same edits (phone=%s)", (phone) => {
    setPhoneViewport(phone);
    const setCell = vi.fn();
    render(
      <RolePermissionMatrixTable
        visibleResources={resources}
        draft={draft}
        saved={saved}
        mutation={{ isPending: false }}
        setCell={setCell}
        role="Create Only"
      />
    );
    const matrix = screen.getByRole("region", { name: "Role permissions matrix" });
    if (phone) {
      expect(within(matrix).queryByRole("table")).toBeNull();
      matrix.querySelectorAll("details").forEach((card) => {
        card.open = true;
      });
    } else {
      expect(within(matrix).getByRole("table")).toBeTruthy();
    }
    // Exactly one editable field per action/resource, even across responsive layouts.
    expect(matrix.querySelectorAll("select")).toHaveLength(resources.length * matrixActions.length);
    const edit = within(matrix).getByLabelText("erp.vouchers edit decision");
    expect(within(edit).getByRole("option", { name: "Allow" })).toBeDisabled();
    expect(within(matrix).getByLabelText("erp.vouchers view decision")).toHaveValue("allow");
    const system = within(matrix).getByLabelText("system.users view decision");
    expect(within(system).getByRole("option", { name: "Allow" })).toBeDisabled();
    fireEvent.change(edit, { target: { value: "deny" } });
    expect(setCell).toHaveBeenCalledWith("erp.vouchers", "edit", "deny");
    expect(within(matrix).getByText("Unsaved")).toBeTruthy();
  });

  it("disables editing while a save is pending", () => {
    setPhoneViewport(true);
    render(
      <RolePermissionMatrixTable
        visibleResources={resources}
        draft={draft}
        saved={saved}
        mutation={{ isPending: true }}
        setCell={vi.fn()}
        role="Manager"
      />
    );
    expect(screen.getByLabelText("erp.vouchers view decision")).toBeDisabled();
  });
});
