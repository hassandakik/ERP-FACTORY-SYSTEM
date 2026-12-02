// @vitest-environment jsdom
/**
 * Phase 8 RTL responsive accessibility, exercised in a DOM: the RTL hardening
 * stylesheet the app loads is applied to real elements after the language is
 * switched, and the computed styles are checked. Business names stay isolated,
 * codes, numbers and numeric inputs stay left-to-right, overlays, sheets and
 * sidebars mirror to the other edge, and only intentional directional icons
 * flip. jsdom does not apply rules inside @layer, so the loader unwraps the one
 * cascade layer the stylesheet uses; selectors and declarations are the
 * shipped ones. The coarse-pointer, reduced-motion and forced-colors media
 * rules (which jsdom cannot evaluate) are checked by
 * scripts/verify-program7d-accessibility-responsive.mjs in the RTL job.
 *
 * Skip navigation focusing the main landmark is exercised in
 * client/src/components/ui/responsive-accessibility.test.tsx and, per shell,
 * tests/ui/app-shell-skip-navigation.test.tsx; dialog and sheet slots in
 * tests/ui/mobile-responsive-phase4-forms-dialogs.test.tsx.
 */
import fs from "node:fs";
import path from "node:path";
import postcss, { type AtRule, type Root } from "postcss";
import { Fragment, act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { HorizontalScrollRegion, SkipLink } from "../client/src/components/ui/responsive-accessibility";
import { applyApplicationLanguageToDocument } from "../client/src/i18n/applicationDirection";
import i18nContractsConfig from "../vitest.config.i18n-contracts";

const STYLESHEET = path.resolve("client/src/styles/rtl-hardening.css");

/** The stylesheet with its relative @imports inlined, as the bundler does. */
function loadStylesheet(file: string): Root {
  const root = postcss.parse(fs.readFileSync(file, "utf8"), { from: file });
  root.walkAtRules("import", (rule) => {
    const target = path.resolve(path.dirname(file), rule.params.replace(/^["']|["']$/g, ""));
    rule.replaceWith(loadStylesheet(target).nodes);
  });
  return root;
}

function applyStylesheet() {
  const root = loadStylesheet(STYLESHEET);
  root.walkAtRules("layer", (rule: AtRule) => {
    if (rule.nodes) rule.replaceWith(rule.nodes);
    else rule.remove();
  });
  const style = document.createElement("style");
  style.textContent = root.toString();
  document.head.appendChild(style);
}

function mount(html: string) {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.appendChild(host);
  return (selector: string) => {
    const element = host.querySelector(selector);
    if (!element) throw new Error(`missing ${selector}`);
    return getComputedStyle(element);
  };
}

afterEach(() => {
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  applyApplicationLanguageToDocument("en", document);
});

describe("Phase 8 RTL responsive accessibility contract", () => {
  it("synchronizes the language and direction across html and body", () => {
    expect(applyApplicationLanguageToDocument("ar", document)).toBe("rtl");
    const root = document.documentElement;
    expect([root.lang, root.dir, root.dataset.applicationLanguage, root.dataset.applicationDirection]).toEqual([
      "ar",
      "rtl",
      "ar",
      "rtl",
    ]);
    expect(document.body.dir).toBe("rtl");
    applyApplicationLanguageToDocument("fr", document);
    expect([root.dir, document.body.dir]).toEqual(["ltr", "ltr"]);
  });

  it("keeps business values isolated while forcing codes and numbers to LTR", () => {
    applyStylesheet();
    applyApplicationLanguageToDocument("ar", document);
    const style = mount(`
      <p id="label">Label</p>
      <span id="stock" data-stock-name>صنف</span>
      <span id="group" data-stock-group-name>Group</span>
      <span id="company" data-company-name>Acme</span>
      <span id="article" data-article-code>HMD-001</span>
      <span id="container" data-container-number>MSCU1234567</span>
      <span id="voucher" data-voucher-number>JV-12</span>
      <span id="money" data-money-value>1,250.00</span>
      <span id="quantity" data-quantity-value>12</span>
      <input id="decimal" inputmode="decimal" />
      <input id="text" />
    `);

    expect(style("#label").direction).toBe("rtl");
    for (const name of ["#stock", "#group", "#company"]) {
      expect(style(name).direction, name).toBe("rtl");
      expect(style(name).unicodeBidi, name).toBe("isolate");
    }
    for (const code of ["#article", "#container", "#voucher", "#money", "#quantity"]) {
      expect([style(code).direction, style(code).unicodeBidi, style(code).textAlign], code).toEqual([
        "ltr",
        "isolate",
        "left",
      ]);
    }
    // jsdom weighs :not() differently from browsers, so only the numeric input's direction is
    // compared here; in Chromium it is also left-aligned.
    expect([style("#decimal").direction, style("#decimal").unicodeBidi]).toEqual(["ltr", "isolate"]);
    expect(style("#text").textAlign).toBe("right");
  });

  it("moves overlay controls, headers and top-bar actions to the start edge", () => {
    applyStylesheet();
    applyApplicationLanguageToDocument("ar", document);
    const style = mount(`
      <div data-slot="dialog-close"></div>
      <div data-slot="sheet-close"></div>
      <div data-slot="dialog-header"></div>
      <div data-slot="dialog-footer"></div>
      <div data-slot="app-top-bar-actions"></div>
      <div data-slot="pos-top-bar-actions"></div>
      <div data-horizontal-scroll-region="true"></div>
    `);
    for (const close of ['[data-slot="dialog-close"]', '[data-slot="sheet-close"]']) {
      expect([style(close).left, style(close).right], close).toEqual(["8px", "auto"]);
    }
    expect(style('[data-slot="dialog-header"]').textAlign).toBe("right");
    expect(style('[data-slot="dialog-header"]').paddingLeft).toBe("32px");
    expect(style('[data-slot="dialog-footer"]').justifyContent).toBe("flex-start");
    for (const actions of ['[data-slot="app-top-bar-actions"]', '[data-slot="pos-top-bar-actions"]']) {
      expect(style(actions).getPropertyValue("margin-inline-start"), actions).toBe("auto");
    }
    expect(style("[data-horizontal-scroll-region]").getPropertyValue("scrollbar-gutter")).toBe("stable both-edges");
  });

  it("mirrors left and right sheets and sidebars independently", () => {
    applyStylesheet();
    applyApplicationLanguageToDocument("ar", document);
    // Border widths only compute for a drawn border, as on the real panels.
    const style = mount(`
      <style>[data-slot="sheet-content"], [data-slot="sidebar-container"], [data-mobile] { border-style: solid; }</style>
      <div id="sheet-left" data-slot="sheet-content" data-sheet-side="left" data-state="open"></div>
      <div id="sheet-right" data-slot="sheet-content" data-sheet-side="right" data-state="open"></div>
      <div data-slot="sidebar" data-side="left" data-state="expanded">
        <div id="sidebar-left" data-slot="sidebar-container"></div>
      </div>
      <div data-slot="sidebar" data-side="right" data-state="expanded">
        <div id="sidebar-right" data-slot="sidebar-container"></div>
      </div>
      <div id="mobile-left" data-slot="sidebar" data-mobile="true" data-sheet-side="left"></div>
      <div id="mobile-right" data-slot="sidebar" data-mobile="true" data-sheet-side="right"></div>
    `);

    for (const left of ["#sheet-left", "#sidebar-left", "#mobile-left"]) {
      expect([style(left).right, style(left).left, style(left).borderLeftWidth], left).toEqual(["0px", "auto", "1px"]);
    }
    for (const right of ["#sheet-right", "#sidebar-right", "#mobile-right"]) {
      expect([style(right).left, style(right).right, style(right).borderRightWidth], right).toEqual([
        "0px",
        "auto",
        "1px",
      ]);
    }
    // The sheets slide in from the mirrored edge.
    expect(style("#sheet-left").getPropertyValue("--tw-enter-translate-x").trim()).toBe("100%");
    expect(style("#sheet-right").getPropertyValue("--tw-enter-translate-x").trim()).toBe("-100%");
  });

  it("mirrors only intentional directional controls", () => {
    applyStylesheet();
    applyApplicationLanguageToDocument("ar", document);
    const style = mount(`
      <svg id="plain"></svg>
      <svg id="back" data-directional-icon="true"></svg>
      <button data-slot="sidebar-trigger"><svg id="trigger"></svg></button>
      <div data-slot="dropdown-menu-sub-trigger"><span></span><svg id="chevron"></svg></div>
    `);
    expect(style("#plain").transform).not.toBe("scaleX(-1)");
    expect(style("#back").transform).toBe("scaleX(-1)");
    expect(style("#trigger").transform).toBe("scaleX(-1)");
    expect(style("#chevron").transform).toBe("rotate(180deg)");
  });

  it("applies none of the mirroring in left-to-right languages", () => {
    applyStylesheet();
    applyApplicationLanguageToDocument("fr", document);
    const style = mount(`
      <style>[data-slot="sheet-content"] { border-style: solid; border-width: 0; }</style>
      <div data-slot="dialog-close"></div>
      <span id="article" data-article-code>HMD-001</span>
      <svg id="back" data-directional-icon="true"></svg>
      <div id="sheet-left" data-slot="sheet-content" data-sheet-side="left"></div>
    `);
    expect(style('[data-slot="dialog-close"]').left).not.toBe("8px");
    expect(style("#article").unicodeBidi).not.toBe("isolate");
    expect(style("#back").transform).not.toBe("scaleX(-1)");
    expect(style("#sheet-left").borderLeftWidth).toBe("0px");
  });

  it("focuses the actual main landmark when skip navigation is activated in Arabic", async () => {
    applyApplicationLanguageToDocument("ar", document);
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(
          Fragment,
          null,
          createElement(SkipLink, null, "تخطي إلى المحتوى الرئيسي"),
          createElement("main", { id: "main-content", tabIndex: -1 }, "Workspace")
        )
      )
    );
    const main = host.querySelector("main") as HTMLElement;
    const scrolled: unknown[] = [];
    main.scrollIntoView = (options?: boolean | ScrollIntoViewOptions) => void scrolled.push(options);
    const link = host.querySelector('a[href="#main-content"]') as HTMLAnchorElement;
    expect(link.textContent).toBe("تخطي إلى المحتوى الرئيسي");

    await act(async () => link.click());
    expect(document.activeElement).toBe(main);
    expect(scrolled).toEqual([{ block: "start" }]);
    expect(window.location.hash).toBe("#main-content");
    await act(async () => root.unmount());
  });

  it("scrolls wide data sideways with the arrow keys it announces in aria-keyshortcuts", async () => {
    applyApplicationLanguageToDocument("ar", document);
    window.matchMedia = ((query: string) => ({ matches: false, media: query })) as typeof window.matchMedia;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(createElement(HorizontalScrollRegion, { label: "Accounts table" }, createElement("table")))
    );
    const region = host.querySelector('[role="region"]') as HTMLElement;
    expect(region.getAttribute("aria-label")).toBe("Accounts table");
    expect(region.getAttribute("aria-keyshortcuts")).toBe("ArrowLeft ArrowRight");
    expect(region.tabIndex).toBe(0);
    Object.defineProperty(region, "scrollWidth", { configurable: true, value: 2000 });
    Object.defineProperty(region, "clientWidth", { configurable: true, value: 500 });
    const scrolls: Array<ScrollToOptions | undefined> = [];
    region.scrollBy = ((options?: ScrollToOptions) => void scrolls.push(options)) as typeof region.scrollBy;

    for (const key of ["ArrowRight", "ArrowLeft", "ArrowUp"]) {
      await act(async () => {
        region.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      });
    }
    expect(scrolls).toEqual([
      { left: 100, behavior: "smooth" },
      { left: -100, behavior: "smooth" },
    ]);
    await act(async () => root.unmount());
  });

  it("runs the release contracts without database startup side effects", () => {
    const test = i18nContractsConfig.test ?? {};
    expect(test.include).toEqual(
      expect.arrayContaining([
        "tests/phase14-i18n-release-gate.test.ts",
        "tests/phase8-rtl-responsive-accessibility.test.ts",
      ])
    );
    expect(test.setupFiles).toBeUndefined();
    expect(test.environment).toBe("node");
  });
});
