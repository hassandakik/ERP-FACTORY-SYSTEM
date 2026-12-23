/** Factory employees and cash accounts as the API returns them, for the employee tabs of the Payroll hub. */
import type { ReactElement } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

const employee = (id: number, firstName: string, changes = {}) => ({
  id,
  code: `E-${id}`,
  firstName,
  lastName: "Uwase",
  department: "Office",
  monthlySalary: "500.00",
  currentBalance: "120.00",
  active: true,
  employeeType: "Office",
  ...changes,
});
export const employees = [
  employee(1, "Alice"),
  employee(2, "Bruno", { code: null, department: null, monthlySalary: "300.00", currentBalance: "-20.00" }),
];
/** The directory endpoint says in a header whether the list is complete. */
export const directory = (rows: unknown[] = employees) => respond(200, rows, { "X-Has-More": "false" });

export function openTab(tab: ReactElement, { api, ...options }: RenderPageOptions = {}) {
  return renderPage(tab, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (fake) => {
      fake.get("/api/factory/employees", directory());
      fake.get("/api/factory/cash-accounts", [
        { id: 4, name: "Main cash", code: "1001" },
        { id: 5, name: "Bank", code: "1002" },
      ]);
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api?.(fake);
    },
  });
}
export const click = async (page: RenderedPage, testId: string) => page.user.click(await screen.findByTestId(testId));
export const fill = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
