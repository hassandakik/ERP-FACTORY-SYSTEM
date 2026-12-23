/** Small user actions shared by whole-page tests: filling fields and picking from Radix menus. */
import { fireEvent, screen, within } from "@testing-library/react";
import type { RenderedPage } from "./pageHarness";

type Field = string | HTMLElement;
const element = (field: Field) => (typeof field === "string" ? screen.getByTestId(field) : field);

/** Replace a field's value in one change event (test id or element). */
export function fill(field: Field, value: string): void {
  fireEvent.change(element(field), { target: { value } });
}

/** Open a select, account picker or combobox and pick the option with this name. */
export async function choose(page: RenderedPage, field: Field, option: string | RegExp): Promise<void> {
  await page.user.click(element(field));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

/** Open a dropdown menu and click one of its items by test id. */
export async function menu(page: RenderedPage, trigger: Field, itemTestId: string): Promise<void> {
  await page.user.click(element(trigger));
  await page.user.click(await screen.findByTestId(itemTestId));
}

/** Labels of the options a select currently offers; leaves it closed. */
export async function optionsOf(page: RenderedPage, field: Field): Promise<string[]> {
  await page.user.click(element(field));
  await screen.findByRole("listbox");
  const names = screen.getAllByRole("option").map((option) => option.textContent ?? "");
  await page.user.keyboard("{Escape}");
  return names;
}

/** Press a button of the confirmation that is on screen (role="alertdialog"). */
export async function answer(page: RenderedPage, button: string | RegExp): Promise<void> {
  await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: button }));
}
