import { screen } from "@testing-library/react";
import type { RenderedPage } from "../pageHarness";

/** Chooses `option` in the closed drop-down called `name`, as a user does. */
export async function pick(page: RenderedPage, name: string | RegExp, option: string | RegExp, index = 0) {
  await page.user.click(screen.getAllByRole("combobox", { name })[index]);
  await page.user.click(await screen.findByRole("option", { name: option }));
}

/** Replaces the text of a field. */
export async function retype(page: RenderedPage, field: HTMLElement, text: string) {
  await page.user.clear(field);
  if (text) await page.user.type(field, text);
}
