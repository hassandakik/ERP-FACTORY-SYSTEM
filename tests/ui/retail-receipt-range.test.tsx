import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateFormatProvider } from "@/contexts/DateFormatContext";
import { RetailReceiptFilterFields } from "@/pages/retail/RetailReceiptFilterFields";
import { renderWithProviders } from "./helpers";

it("moves the receipt date range without applying the draft", async () => {
  const onChange = vi.fn();
  const value = { receivedFrom: "2026-11-27", receivedTo: "2026-11-30", sack: "SACK-001" };
  renderWithProviders(
    <DateFormatProvider>
      <RetailReceiptFilterFields value={value} onChange={onChange} />
    </DateFormatProvider>,
    { seedQueries: [[["/api/user-preferences"], { dateFormat: "DD/MM/YYYY" }]] }
  );
  const from = screen.getByRole("button", { name: "Received from" });
  const user = userEvent.setup();
  await user.click(screen.getByTestId("button-prev-day"));
  expect(from).not.toHaveTextContent("27/11/2026");
  await user.click(screen.getByTestId("button-next-day"));
  expect(from).toHaveTextContent("27/11/2026");
  expect(onChange).not.toHaveBeenCalled();
});
