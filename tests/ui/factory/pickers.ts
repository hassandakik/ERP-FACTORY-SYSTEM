/** Steps for the shared drop-downs of the Factory screens, named the way a person reads them. */
import { screen } from "@testing-library/react";
import type { RenderedPage } from "../pageHarness";

type Page = Pick<RenderedPage, "user">;
/** Opens the control with this test id and clicks one of its options. */
export async function pickOption(page: Page, testId: string, option: string | RegExp) {
  await page.user.click(await screen.findByTestId(testId));
  await page.user.click(await screen.findByRole("option", { name: option }));
}
/** The texts of a table row's cells. */
export function rowCells(testId: string) {
  return Array.from(screen.getByTestId(testId).querySelectorAll("td"), (cell) => cell.textContent);
}
/** The element with this test id as a file input, for uploads. */
export function fileInput(testId: string): HTMLInputElement {
  const input = screen.getByTestId(testId);
  if (!(input instanceof HTMLInputElement)) throw new Error(`${testId} is not an input`);
  return input;
}
/** Opens the account picker with this label (searched in `scope`) and chooses the named account. */
export async function pickAccount(page: Page, scope: Pick<typeof screen, "getByRole">, label: string, account: string) {
  await page.user.click(scope.getByRole("combobox", { name: label }));
  await page.user.click(await screen.findByRole("option", { name: account }));
}
