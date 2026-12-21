import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomDataReadEditor } from "@/pages/settings/users/CustomDataReadEditor";
import { CustomTypeStart } from "@/pages/settings/users/CustomTypeStart";
import { CustomTypePreview } from "@/pages/settings/users/CustomTypePreview";
import { newCustomType } from "@shared/customTypeEditorTools";

vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguageCode: () => "en",
}));
afterEach(cleanup);

describe("custom type editor shortcuts", () => {
  it("starts a shared Accountant policy without employees or mutations", () => {
    const edit = vi.fn();
    render(<CustomTypeStart edit={edit} pending={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Accountant" }));
    expect(edit).toHaveBeenCalledOnce();
    expect(edit.mock.calls[0][0]).toMatchObject({
      name: "Accountant",
      members: [],
      businessActions: [],
      factoryPages: [],
      grants: expect.arrayContaining(["page_accounts", "page_vouchers"]),
    });
  });

  it("does not silently activate the read pilot or change user assignments", () => {
    const entry = newCustomType("type", "Warehouse", "warehouse");
    entry.members = [23, 45];
    const update = vi.fn();
    const { rerender } = render(<CustomDataReadEditor entry={entry} update={update} />);
    const toggle = screen.getByRole("checkbox", { name: "Restrict data reads (pilot)" });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    expect(update).toHaveBeenCalledWith({ ...entry, strictDataReads: true });
    rerender(<CustomDataReadEditor entry={{ ...entry, businessActions: undefined }} update={update} />);
    expect(screen.getByRole("checkbox")).toBeDisabled();
  });

  it("previews configured deletion windows without pretending to impersonate an employee", () => {
    const entry = newCustomType("type", "Sales", "sales");
    entry.businessActions = [{ resource: "erp.customers", action: "delete", days: 7 }];
    render(<CustomTypePreview entry={entry} />);
    fireEvent.click(screen.getByText("Preview configured access"));
    expect(screen.getByText(/not an employee login/)).toBeTruthy();
    expect(screen.getByText(/delete · 7 days/i)).toBeTruthy();
  });
});
