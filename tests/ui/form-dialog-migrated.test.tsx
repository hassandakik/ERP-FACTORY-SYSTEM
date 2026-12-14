import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Employee } from "@shared/schema";

import { useFormDialogForm } from "@/components/form-dialog/useFormDialogForm";
import { AttendanceAdminApprovalDialog } from "@/pages/factory/factoryattendance/components/AttendanceAdminApprovalDialog";
import { SupplierBrokerLinkDialog } from "@/pages/factory/factory-suppliers/SupplierBrokerLinkDialog";
import { SupplierStatementRenameDialog } from "@/pages/factory/factory-suppliers/SupplierStatementRenameDialog";
import type { SupplierWithBalance } from "@/pages/factory/factory-suppliers/factorySupplierTypes";
import {
  AddWorkerDeductionDialog,
  emptyWorkerDeduction,
  workerDeductionSchema,
  type WorkerDeductionFormData,
} from "@/pages/payroll/AddWorkerDeductionDialog";

afterEach(() => cleanup());

function submitButton(testId: string) {
  return screen.getByTestId(testId) as HTMLButtonElement;
}

describe("dialogs migrated onto FormDialog", () => {
  it("attendance admin approval: shows a field message for a blank username and sends trimmed credentials", async () => {
    const onApprove = vi.fn();
    render(
      <AttendanceAdminApprovalDialog
        open
        onOpenChange={() => undefined}
        onApprove={onApprove}
        isPending={false}
        dates={[]}
      />
    );
    const user = userEvent.setup();
    const username = screen.getByLabelText("Admin username");
    expect(submitButton("button-confirm-attendance-admin-approval").disabled).toBe(true);

    await user.click(username);
    await user.tab();
    expect(await screen.findByText("This field is required.")).toBeTruthy();
    expect(username.getAttribute("aria-invalid")).toBe("true");

    await user.type(username, "  boss  ");
    await user.type(screen.getByLabelText("Admin password"), "s3cret");
    await waitFor(() => expect(submitButton("button-confirm-attendance-admin-approval").disabled).toBe(false));
    await user.click(submitButton("button-confirm-attendance-admin-approval"));
    await waitFor(() => expect(onApprove).toHaveBeenCalledWith({ adminUsername: "boss", adminPassword: "s3cret" }));
  });

  it("worker deduction: refuses a zero amount with a field message, then saves the worker, amount and date", async () => {
    const onSubmit = vi.fn();
    const workers = [{ id: 7, firstName: "Ada", lastName: "Banda" }] as unknown as Employee[];
    function Harness() {
      const form = useFormDialogForm(workerDeductionSchema, emptyWorkerDeduction());
      return (
        <AddWorkerDeductionDialog
          open
          onOpenChange={() => undefined}
          form={form}
          workerStaff={workers}
          isPending={false}
          onSubmit={(data: WorkerDeductionFormData) => onSubmit(data)}
        />
      );
    }
    render(<Harness />);
    const user = userEvent.setup();

    await user.click(screen.getByTestId("select-deduction-worker"));
    await user.click(await screen.findByRole("option", { name: "Ada Banda" }));
    const amount = screen.getByTestId("input-deduction-amount");
    await user.type(amount, "0");
    await user.tab();
    expect(await screen.findByText("Enter a number greater than zero.")).toBeTruthy();
    expect(submitButton("button-save-deduction").disabled).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(amount);
    await user.type(amount, "25");
    await user.type(screen.getByTestId("textarea-deduction-reason"), " broken tool ");
    await waitFor(() => expect(submitButton("button-save-deduction").disabled).toBe(false));
    await user.click(submitButton("button-save-deduction"));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        workerId: "7",
        amount: "25",
        reason: "broken tool",
        deductionDate: new Date().toLocaleDateString("en-CA"),
      })
    );
  });

  it("supplier rename: starts from the current name, refuses a blank name and renames on Enter", async () => {
    const onRename = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <span data-testid="rename-state">{open ? "open" : "closed"}</span>
          <SupplierStatementRenameDialog
            showRename={open}
            setShowRename={setOpen}
            renameDraft="Old Co"
            onRenameSupplier={onRename}
            statementSupplierId={5}
          />
        </>
      );
    }
    render(<Harness />);
    const user = userEvent.setup();
    const input = screen.getByTestId("input-rename-supplier") as HTMLInputElement;
    expect(input.value).toBe("Old Co");
    await waitFor(() => expect(submitButton("button-confirm-rename").disabled).toBe(false));

    await user.clear(input);
    await user.tab();
    expect(await screen.findByText("This field is required.")).toBeTruthy();
    expect(submitButton("button-confirm-rename").disabled).toBe(true);

    await user.type(input, "New Co{Enter}");
    await waitFor(() => expect(onRename).toHaveBeenCalledWith(5, "New Co"));
    expect(screen.getByTestId("rename-state").textContent).toBe("closed");
  });

  it("supplier broker link: needs a destination, then unlinks to a standalone supplier", async () => {
    const onConfirm = vi.fn();
    const supplier = {
      id: 1,
      name: "Child supplier",
      parentId: 2,
      companyId: 9,
      isActive: true,
      isBroker: false,
    } as unknown as SupplierWithBalance;
    const broker = { ...supplier, id: 2, name: "Broker A", parentId: null, isBroker: true };
    render(
      <SupplierBrokerLinkDialog
        supplier={supplier}
        allSuppliers={[supplier, broker as SupplierWithBalance]}
        onClose={() => undefined}
        isPending={false}
        onConfirm={onConfirm}
      />
    );
    const user = userEvent.setup();
    expect(submitButton("button-confirm-supplier-broker-link").disabled).toBe(true);

    await user.click(screen.getByTestId("select-supplier-broker-destination"));
    await user.click(await screen.findByRole("option", { name: "Unlink — standalone supplier" }));
    await waitFor(() => expect(submitButton("button-confirm-supplier-broker-link").disabled).toBe(false));
    expect(submitButton("button-confirm-supplier-broker-link").textContent).toContain("Confirm Unlink");
    await user.click(submitButton("button-confirm-supplier-broker-link"));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(null));
  });
});
