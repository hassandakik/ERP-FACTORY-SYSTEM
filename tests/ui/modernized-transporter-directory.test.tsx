import { screen, within } from "@testing-library/react";
import { renderPage } from "./pageHarness";
import { FactoryTransportersFilterTable } from "@/pages/factory/transporters/FactoryTransportersFilterTable";
import { transporterFields, transporterLabels } from "@/pages/factory/transporters/factoryTransporterFilterModel";

import { emulateViewport } from "./viewport";

/** Phone (390px) or desktop (1280px) viewport for useErpPhoneLayout. */
function setPhoneViewport(phone: boolean) {
  emulateViewport(phone ? 390 : 1280);
}

describe("modernized transporter directory", () => {
  it.each([false, true])("renders one filter per column and retains all amounts (phone=%s)", async (phone) => {
    setPhoneViewport(phone);
    const onSelect = vi.fn();
    const page = renderPage(
      <FactoryTransportersFilterTable
        rows={[
          {
            id: 5,
            name: "Long transporter name",
            phone: "+961 123456",
            totalCharged: 1200,
            totalPaid: 400,
            outstanding: 800,
          },
        ]}
        renderFilter={(field, surface) => (
          <button data-testid={surface + "-" + field}>{transporterLabels[field]}</button>
        )}
        onSelect={onSelect}
      />,
      { company: { id: 1, companyType: "factory" }, appMode: "factory", route: "/factory/transporters" }
    );
    const surface = phone ? "mobile" : "desktop";
    const other = phone ? "desktop" : "mobile";
    for (const field of transporterFields) {
      expect(screen.getAllByTestId(surface + "-" + field)).toHaveLength(1);
      expect(screen.queryByTestId(other + "-" + field)).toBeNull();
    }
    const directory = screen.getByRole("region", { name: "Transporter directory" });
    const row = within(directory).getByTestId("row-transporter-5");
    expect(row).toHaveTextContent("$1,200.00");
    expect(row).toHaveTextContent("$400.00");
    expect(row).toHaveTextContent("$800.00");
    if (phone) {
      // The card names each amount beside it.
      expect(row).toHaveTextContent("Outstanding (USD)$800.00");
    }
    await page.user.click(row);
    expect(onSelect).toHaveBeenCalledWith(5);
  });
});
