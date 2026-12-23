import { execFileSync } from "node:child_process";
import os from "node:os";

const TABLE_REGION_SELECTOR = "[data-table-scroll-region], [data-horizontal-scroll]";

export function isCanonicalWorkspaceRoute(group, route) {
  const pathname = route.split("?")[0];
  const matchesPattern = (pattern, concreteRoute) => {
    const expected = pattern.split("/");
    const actual = concreteRoute.split("/");
    return expected.length === actual.length &&
      expected.every((segment, index) => segment.startsWith(":") || segment === actual[index]);
  };
  return group.routes.some((candidate) => candidate.split("?")[0] === pathname) ||
    group.parameterized.some((pattern) => matchesPattern(pattern, pathname));
}

export function outermostTableRegions(elements, selector = TABLE_REGION_SELECTOR) {
  return elements.filter((element) => !element.parentElement?.closest(selector));
}

const desktopProfiles = [
  { name: "desktop-1366-100", width: 1366, height: 638, deviceScaleFactor: 1 },
  { name: "desktop-1366-125", width: 1093, height: 510, deviceScaleFactor: 1.25 },
  { name: "desktop-1366-150", width: 911, height: 425, deviceScaleFactor: 1.5 },
  { name: "desktop-1920-100", width: 1920, height: 950, deviceScaleFactor: 1 },
  { name: "desktop-1920-125", width: 1536, height: 760, deviceScaleFactor: 1.25 },
  { name: "desktop-1920-150", width: 1280, height: 633, deviceScaleFactor: 1.5 },
  { name: "desktop-2560-100", width: 2560, height: 1310, deviceScaleFactor: 1 },
  { name: "desktop-2560-125", width: 2048, height: 1048, deviceScaleFactor: 1.25 },
  { name: "desktop-2560-150", width: 1707, height: 873, deviceScaleFactor: 1.5 },
].map((profile) => ({ ...profile, isMobile: false, hasTouch: false }));

export function desktopAuditSettings(env = process.env, host = os) {
  const mode = env.ERP_DESKTOP_AUDIT || "";
  if (!mode) return null;
  if (!["emulated", "windows10-native"].includes(mode)) throw new Error("Unknown ERP_DESKTOP_AUDIT mode");
  const url = new URL(env.ERP_SMOKE_BASE_URL || "http://127.0.0.1:5000");
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
    throw new Error("Desktop audit requires a disposable localhost ERP, never production");
  }
  const metadata = { mode, platform: host.platform(), release: host.release(), version: host.version() };
  if (mode === "emulated") {
    const selected = (env.ERP_DUO_VIEWPORTS || desktopProfiles.map((p) => p.name).join(",")).split(",");
    const viewports = desktopProfiles.filter((profile) => selected.includes(profile.name));
    if (viewports.length !== new Set(selected).size) throw new Error("Unknown desktop viewport profile");
    return {
      metadata,
      viewports,
      launch: { headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] },
      note: "Effective CSS viewport and device pixel ratio emulation; not native Windows scaling or browser zoom.",
    };
  }
  if (host.platform() !== "win32") throw new Error("Native Windows 10 audit requires a Windows host");
  const caption = execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_OperatingSystem).Caption"],
    { encoding: "utf8" }
  ).trim();
  if (!/\bWindows 10\b/i.test(caption))
    throw new Error("Native test requires Windows 10, not Windows Server or Windows 11");
  const browser = env.ERP_NATIVE_BROWSER;
  const executablePath = env.ERP_NATIVE_EXECUTABLE;
  if (!["edge", "chrome"].includes(browser) || !executablePath || !env.ERP_NATIVE_LABEL) {
    throw new Error(
      "Set ERP_NATIVE_BROWSER, ERP_NATIVE_EXECUTABLE and ERP_NATIVE_LABEL (actual display scale and zoom)"
    );
  }
  return {
    metadata: { ...metadata, caption, requestedBrowser: browser, operatorLabel: env.ERP_NATIVE_LABEL },
    viewports: [{ name: "native-" + browser }],
    launch: { headless: false, defaultViewport: null, executablePath, args: ["--start-maximized"] },
    note: "Native Windows 10 headed browser; no viewport or DPR override. Display/zoom label is operator-reported.",
  };
}

export async function recordDesktopBrowser(settings, browser) {
  if (!settings) return null;
  const version = await browser.version();
  const userAgent = await browser.userAgent();
  const requested = settings.metadata.requestedBrowser;
  if (requested === "edge" && !/\bEdg\//.test(userAgent)) throw new Error("Executable did not launch Microsoft Edge");
  if (requested === "chrome" && (!/\bChrome\//.test(userAgent) || /\bEdg\//.test(userAgent))) {
    throw new Error("Executable did not launch Google Chrome");
  }
  return { ...settings.metadata, version, userAgent };
}

export async function readDesktopSurface(page) {
  return page.evaluate((tableRegionSelector) => {
    const main = document.getElementById("main-content");
    const boundary = main?.querySelector('[data-ux-consistency-boundary="true"]');
    const region = main?.getBoundingClientRect();
    const content = boundary?.getBoundingClientRect();
    const style = main ? getComputedStyle(main) : null;
    const available =
      main && style ? main.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) : null;
    const visible = (el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility !== "hidden";
    };
    const tableRegions = Array.from(main?.querySelectorAll(tableRegionSelector) || [])
      .filter(visible)
      .filter((element) => !element.parentElement?.closest(tableRegionSelector));
    // Measure the outermost scroll owner only; nested inner content is not a
    // separate workspace region when its parent already owns scrolling.
    const tables = tableRegions.map((el) => {
      const rect = el.getBoundingClientRect();
      return {
        width: rect.width,
        height: rect.height,
        scrollWidth: el.scrollWidth,
        scrollHeight: el.scrollHeight,
        overflowX: getComputedStyle(el).overflowX,
        overflowY: getComputedStyle(el).overflowY,
      };
    });
    return {
      dpr: window.devicePixelRatio,
      screen: { width: window.screen.width, height: window.screen.height },
      outer: { width: window.outerWidth, height: window.outerHeight },
      visualScale: window.visualViewport?.scale,
      available,
      workspaceWidth: content?.width ?? null,
      workspaceHeight: content?.height ?? null,
      mainBottom: region?.bottom ?? null,
      viewportHeight: innerHeight,
      tables,
      mainHasContent: Boolean(main && main.innerText.trim()),
    };
  }, TABLE_REGION_SELECTOR);
}

export function assertDesktopSurface(surface, label) {
  const failures = [];
  if (!surface.mainHasContent || !surface.workspaceHeight) failures.push(label + ": workspace route not rendered");
  if (
    surface.workspaceWidth !== null &&
    surface.available !== null &&
    Math.abs(surface.workspaceWidth - surface.available) > 2
  ) {
    failures.push(label + ": workspace does not fill available width");
  }
  if (surface.mainBottom !== null && surface.mainBottom > surface.viewportHeight + 2) {
    failures.push(label + ": main extends beyond viewport");
  }
  for (const table of surface.tables) {
    if (surface.available !== null && table.width > surface.available + 2) {
      failures.push(label + ": table scroll region exceeds available workspace");
    }
    if (table.scrollWidth > table.width + 3 && !["auto", "scroll"].includes(table.overflowX)) {
      failures.push(label + ": overflowing table has no horizontal scroll owner");
    }
  }
  return [...new Set(failures)];
}

// Retired entry points and workspace-specific fallbacks in the disposable desktop companies.
// Check the old link AND open its destination directly, including the selected tab.
const desktopLinks = {
  erp: {
    "/location-inventory": "/inventory?tab=by-location",
    "/stock-items": "/stock?tab=items",
    "/stock-otw": "/inventory?tab=on-the-way",
    "/sold-containers": "/containers",
    "/suppliers": "/parties?tab=suppliers",
    "/customers": "/parties?tab=customers",
    "/stock-query": "/stock?tab=query",
    "/offload-item-search": "/stock?tab=offload",
    "/location-summary": "/stock?tab=query",
    "/stock-transfers": "/sales-tools?tab=transfers",
    "/combined-inventory": "/inventory?tab=on-the-way&view=combined",
    "/pos-daybook": "/sales-tools?tab=transfers",
    "/pos-price-list": "/sales-tools?tab=pricelist",
    "/price-list": "/sales-tools?tab=pricelist",
    // The ERP fixture cannot enter Factory mode. Factory pages are audited in PHASE9-FACTORY.
    "/factory-production": "/", "/bales": "/", "/production-bales": "/", "/bale-products": "/",
    "/intercompany/payments": "/vouchers?tab=payment",
  },
  factory: {
    "/factory/production-bonuses": "/factory/production-report?section=production",
    "/factory/finance": "/factory/payroll-hub?section=workers&tab=workers",
    "/factory/suppliers": "/factory/parties?section=suppliers",
    "/factory/containers": "/factory/containers-hub",
    "/factory/pressing": "/factory/stock-entry",
    "/factory/finalize": "/factory/stock-entry",
    "/factory/stock-otw": "/factory/containers-hub",
    "/factory/production-summary": "/factory/intelligence/production-hub?section=production-summary",
    "/factory/sales/loading/pending": "/factory/sales/loadings?tab=pending",
    "/factory/stock-allocation": "/factory/stock-allocation-v5",
    "/factory/stock-allocation-v3": "/factory/stock-allocation-v5",
    "/factory/customers": "/factory/parties?section=customers",
    "/factory/insurance": "/factory/payroll-hub?section=insurance",
    "/factory/employees": "/factory/payroll-hub?section=employees&tab=employees",
    "/factory/workers": "/factory/payroll-hub?section=workers&tab=workers",
    "/factory/worker-payroll": "/factory/payroll-hub?section=workers&tab=payroll",
    "/factory/supplier-report": "/factory/intelligence/supplier-hub?section=report",
    "/factory/supplier-statement": "/factory/intelligence/supplier-hub?section=statement",
    "/factory/users": "/factory/settings",
    "/factory/intelligence/profitability": "/factory/intelligence/financial-hub",
    "/factory/intelligence/supplier-scores": "/factory/intelligence/supplier-hub?section=scores",
    "/factory/intelligence/mix-optimizer": "/factory/intelligence/production-hub?section=mix-optimizer",
    "/factory/intelligence/cashflow": "/factory/intelligence/financial-hub",
    "/factory/intelligence/waste": "/factory/intelligence/production-hub?section=waste",
    "/factory/bale-ledger": "/factory/others?tab=product-comparison",
    "/factory/net-profit-analytics": "/factory/intelligence/financial-hub",
    "/factory/net-position": "/factory/intelligence/financial-hub",
  },
  properties: {
    "/properties/container-trading": "/properties/po-import",
    "/properties/linked-trades": "/properties/containers",
    "/properties/intercompany-payments": "/properties/vouchers?tab=payment",
    "/properties/intercompany-lifecycle": "/properties/containers",
  },
  "supplier-partner": {
    "/sp": "/sp/reports", "/sp/opening-stock": "/sp/reports", "/sp/aliases": "/sp/reports",
    "/sp/golden-coast": "/sp/reports", "/sp/migration": "/sp/setup", "/sp/gc-migration": "/sp/setup",
  },
  pos: { "/pos": "/", "/pos-dashboard": "/", "/pos-import": "/", "/pos-settings": "/my-settings" },
  "retail-pos": { "/": "/retail/pos", "/pos": "/retail/pos" },
};

export function desktopDestination(workspace, route) {
  const base = { erp: "/vouchers", factory: "/factory/vouchers", properties: "/properties/vouchers" }[workspace];
  const edit = route.match(/^(.*\/vouchers)\/([1-9]\d*)\/edit$/);
  if (edit && edit[1] === base) return base + "?edit=" + edit[2] + "&tab=journal&from=daybook";
  return desktopLinks[workspace]?.[route] ?? route;
}
