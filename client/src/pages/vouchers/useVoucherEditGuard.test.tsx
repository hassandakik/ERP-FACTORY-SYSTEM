import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { hasUnsavedEdits } from "@/lib/escape-guards";
import { useVoucherEditGuard } from "./useVoucherEditGuard";

afterEach(cleanup);

function Journal({ account }: { account: string }) {
  const bar = useVoucherEditGuard(false);
  return (
    <form>
      <input aria-label="Account" defaultValue="Cash" data-voucher-account={account} />
      <input aria-label="Narration" defaultValue="" />
      <div ref={bar} />
    </form>
  );
}

it("ignores transient journal search text but protects a changed account and narration", () => {
  const { rerender } = render(<Journal account="ledger:7" />);
  const picker = screen.getByLabelText("Account");
  fireEvent.focus(picker);
  fireEvent.change(picker, { target: { value: "" } });
  fireEvent.blur(picker);
  expect(hasUnsavedEdits()).toBe(false);
  fireEvent.change(picker, { target: { value: "Cas" } });
  expect(hasUnsavedEdits()).toBe(false);

  fireEvent.change(picker, { target: { value: "Cash" } });
  rerender(<Journal account="ledger:8" />);
  expect(hasUnsavedEdits()).toBe(true);
  rerender(<Journal account="bank:7" />);
  expect(hasUnsavedEdits()).toBe(true);
  rerender(<Journal account="ledger:7" />);
  expect(hasUnsavedEdits()).toBe(false);
  fireEvent.change(screen.getByLabelText("Narration"), { target: { value: "Edited" } });
  expect(hasUnsavedEdits()).toBe(true);
});
