import { beforeEach, afterEach } from "vitest";
import { ERP_PHONE_LAYOUT_QUERY } from "@/lib/breakpoints";

export function phoneViewport() {
  const layout = { phone: false };
  const original = window.matchMedia;
  beforeEach(() => {
    layout.phone = false;
    window.matchMedia = (query: string) => ({
      matches: query === ERP_PHONE_LAYOUT_QUERY && layout.phone,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    });
  });
  afterEach(() => {
    window.matchMedia = original;
  });
  return layout;
}
