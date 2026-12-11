/** Mount the Retail product editor dialog on its own, as the inventory page opens it. */
import React from "react";
import { screen } from "@testing-library/react";
import { vi } from "vitest";
import { ProductEditor } from "@/pages/retail/RetailProductEditor";
import { ConfirmHost } from "@/components/ConfirmHost";
import type { RetailProduct } from "@/pages/retail/retailInventoryTypes";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../pageHarness";
import { MAIN, MALL, NO_BRAND_ROW, ZARA } from "./retail-inventory-fixtures";

export interface EditorPage extends RenderedPage {
  onOpenChange: ReturnType<typeof vi.fn>;
  /** Close and reopen the dialog, as the inventory page does between products. */
  reopen: (product?: RetailProduct | null) => void;
}

export function openEditor(options: RenderPageOptions & { product?: RetailProduct | null } = {}): EditorPage {
  const { product = null, ...rest } = options;
  const onOpenChange = vi.fn();
  const editor = (open: boolean, current: RetailProduct | null) => (
    <>
      <ProductEditor
        open={open}
        onOpenChange={onOpenChange}
        product={current}
        brands={[ZARA, NO_BRAND_ROW]}
        locations={[MAIN, MALL, { id: 3, code: "OLD", name: "Closed Shop", active: false }]}
      />
      <ConfirmHost />
    </>
  );
  const page = renderPage(editor(true, product), { company: { companyType: "retail" }, ...rest });
  return {
    ...page,
    onOpenChange,
    reopen: (next = product) => {
      page.rerender(editor(false, next));
      page.rerender(editor(true, next));
    },
  };
}

export function field(label: string, index = 0): HTMLInputElement {
  return screen.getAllByLabelText(label)[index] as HTMLInputElement;
}

export async function setField(page: RenderedPage, label: string, value: string, index = 0) {
  const input = field(label, index);
  await page.user.clear(input);
  if (value) await page.user.type(input, value);
}

/** Choose an option in one of the editor's Radix selects (Brand, Stock location). */
export async function choose(page: RenderedPage, trigger: HTMLElement, option: string) {
  await page.user.click(trigger);
  await page.user.click(await screen.findByRole("option", { name: option }));
}

export const SAVE = { name: "Save product" };
