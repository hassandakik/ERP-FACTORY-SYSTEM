#!/usr/bin/env node
/**
 * Retail POS layout in a real browser (jsdom cannot measure layout).
 *
 * Signs in as the disposable fixture's POS-role user, switches to the Retail
 * fixture company and opens /retail/pos at phone, tablet and desktop sizes.
 * Measured, not read from class names:
 *   - below the xl breakpoint (1280px) the sale panel and the item picker share
 *     one column: on phones (under 640px) the picker comes first, so scanning and
 *     search are on screen without scrolling past the checkout; on tablets the
 *     picker is stacked under the sale panel;
 *   - from xl up they sit side by side in two columns, the picker at least
 *     360px wide and level with the sale panel;
 *   - no viewport scrolls horizontally.
 * Requires the browser-smoke fixture with ERP_DUO_CREATE_FIXTURES=1 (Retail
 * company PHASE9-RETAIL and the `<ERP_SMOKE_USERNAME>_duo_pos` user).
 */
import fs from "node:fs/promises";
import path from "node:path";
import puppeteer from "puppeteer";

import { awaitAuthenticatedShell, signInWithOneRetry, watchSignInResponses } from "./lib/browser-smoke-signin.mjs";

const BASE_URL = (process.env.ERP_SMOKE_BASE_URL || "http://127.0.0.1:5000").replace(/\/$/, "");
const USERNAME = process.env.ERP_RETAIL_POS_USERNAME || `${process.env.ERP_SMOKE_USERNAME || ""}_duo_pos`;
const PASSWORD = process.env.ERP_SMOKE_PASSWORD || "";
const COMPANY_CODE = process.env.ERP_RETAIL_POS_COMPANY || "PHASE9-RETAIL";
const TIMEOUT_MS = Number(process.env.ERP_SMOKE_TIMEOUT_MS || 45_000);
const OUTPUT_DIR = path.resolve(
  process.env.ERP_RETAIL_POS_OUTPUT_DIR || "artifacts/ux-regression-browser/retail-pos-layout"
);
const XL = 1280;

if (!process.env.ERP_SMOKE_USERNAME && !process.env.ERP_RETAIL_POS_USERNAME) {
  console.error("Retail POS layout smoke requires ERP_SMOKE_USERNAME (or ERP_RETAIL_POS_USERNAME) and ERP_SMOKE_PASSWORD.");
  process.exit(1);
}
if (!PASSWORD) {
  console.error("Retail POS layout smoke requires ERP_SMOKE_PASSWORD.");
  process.exit(1);
}

const VIEWPORTS = [
  { name: "phone-360", width: 360, height: 800, isMobile: true, hasTouch: true },
  { name: "tablet-768", width: 768, height: 1024, isMobile: true, hasTouch: true },
  { name: "tablet-landscape-1024", width: 1024, height: 768, isMobile: true, hasTouch: true },
  { name: "desktop-1440", width: 1440, height: 900, isMobile: false, hasTouch: false },
];

const report = { startedAt: new Date().toISOString(), baseUrl: BASE_URL, cases: [], failures: [] };

async function settle(page) {
  await new Promise((resolve) => setTimeout(resolve, 650));
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function closeLanguageOnboarding(page) {
  const dialogSelector = '[data-testid="language-onboarding-dialog"]';
  const open = await page.evaluate((selector) => {
    const dialog = document.querySelector(selector);
    if (!(dialog instanceof HTMLElement)) return false;
    const style = getComputedStyle(dialog);
    return style.display !== "none" && style.visibility !== "hidden";
  }, dialogSelector);
  if (!open) return;
  await page.click('[data-testid="language-onboarding-en"]');
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="language-onboarding-continue"]')?.hasAttribute("disabled"),
    { timeout: TIMEOUT_MS }
  );
  await page.click('[data-testid="language-onboarding-continue"]');
  await page.waitForFunction(
    (selector) => {
      const dialog = document.querySelector(selector);
      if (!(dialog instanceof HTMLElement)) return true;
      const style = getComputedStyle(dialog);
      return dialog.dataset.state === "closed" || style.display === "none" || style.visibility === "hidden";
    },
    { timeout: TIMEOUT_MS },
    dialogSelector
  );
}

async function loginOnce(page) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded", timeout: TIMEOUT_MS });
  await page.waitForSelector('[data-testid="input-username"]', { visible: true, timeout: TIMEOUT_MS });
  await page.type('[data-testid="input-username"]', USERNAME);
  await page.type('[data-testid="input-password"]', PASSWORD);
  const signIn = watchSignInResponses(page);
  try {
    await page.click('[data-testid="button-login"]');
    await awaitAuthenticatedShell(
      signIn,
      page.waitForFunction(
        () => window.location.pathname !== "/login" && Boolean(document.getElementById("main-content")),
        { timeout: TIMEOUT_MS }
      )
    );
  } finally {
    signIn.stop();
  }
  await settle(page);
  await closeLanguageOnboarding(page);
}

async function selectCompany(page) {
  await page.evaluate(async (code) => {
    const listResponse = await fetch("/api/user/companies", { credentials: "include", cache: "no-store" });
    if (!listResponse.ok) throw new Error(`Company list failed (${listResponse.status})`);
    const companies = await listResponse.json();
    const assignment = Array.isArray(companies) ? companies.find((company) => company.companyCode === code) : undefined;
    const companyId = Number(assignment?.companyId);
    if (!Number.isInteger(companyId) || companyId <= 0) throw new Error(`${code} is unavailable`);
    const switchResponse = await fetch("/api/auth/set-company", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ companyId }),
    });
    if (!switchResponse.ok) throw new Error(`Company switch failed (${switchResponse.status})`);
    localStorage.setItem("selectedCompanyId", String(companyId));
  }, COMPANY_CODE);
}

/** Measures the Retail POS workspace columns and the page's horizontal overflow. */
async function measure(page) {
  return page.evaluate(() => {
    const checkout = document.querySelector('[aria-label="Retail checkout"]');
    let grid = checkout?.parentElement ?? null;
    while (grid && getComputedStyle(grid).display !== "grid") grid = grid.parentElement;
    const columns = grid ? [...grid.children].filter((child) => child instanceof HTMLElement) : [];
    const box = (element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width };
    };
    const root = document.documentElement;
    return {
      path: window.location.pathname,
      checkoutFound: Boolean(checkout),
      gridFound: Boolean(grid),
      tracks: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length : 0,
      childCount: columns.length,
      sale: columns[0] ? box(columns[0]) : null,
      picker: columns[1] ? box(columns[1]) : null,
      saleHoldsCheckout: Boolean(columns[0] && checkout && columns[0].contains(checkout)),
      scrollWidth: root.scrollWidth,
      viewportWidth: root.clientWidth,
    };
  });
}

function check(viewport, state) {
  const failures = [];
  const fail = (message) => failures.push(`${viewport.name}: ${message}`);
  if (state.path !== "/retail/pos") fail(`expected /retail/pos, landed on ${state.path}`);
  if (!state.checkoutFound || !state.gridFound) return [...failures, `${viewport.name}: Retail POS workspace not found`];
  if (state.childCount !== 2 || !state.sale || !state.picker) {
    return [...failures, `${viewport.name}: expected the sale panel and the item picker, found ${state.childCount}`];
  }
  if (!state.saleHoldsCheckout) fail("the checkout is not inside the first (sale) column");
  if (viewport.width < XL) {
    if (state.tracks !== 1) fail(`expected one column below ${XL}px, found ${state.tracks}`);
    if (viewport.width < 640) {
      if (state.picker.bottom > state.sale.top + 1) fail("the item picker is not above the sale panel on a phone");
    } else if (state.picker.top < state.sale.bottom - 1) fail("the item picker is not stacked under the sale panel");
  } else {
    if (state.tracks !== 2) fail(`expected two columns from ${XL}px, found ${state.tracks}`);
    if (state.picker.left < state.sale.right - 1) fail("the item picker is not beside the sale panel");
    if (state.picker.width < 360 - 0.5) fail(`the item picker is ${Math.round(state.picker.width)}px wide, under 360px`);
    if (Math.abs(state.picker.top - state.sale.top) > 2) fail("the item picker is not level with the sale panel");
  }
  if (state.scrollWidth > state.viewportWidth + 1) {
    fail(`the page scrolls horizontally (${state.scrollWidth}px content in ${state.viewportWidth}px)`);
  }
  return failures;
}

await fs.mkdir(OUTPUT_DIR, { recursive: true });
const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--disable-setuid-sandbox"] });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(TIMEOUT_MS);
  await page.setViewport(VIEWPORTS[VIEWPORTS.length - 1]);
  await signInWithOneRetry(() => loginOnce(page));
  await selectCompany(page);

  for (const viewport of VIEWPORTS) {
    await page.setViewport(viewport);
    await page.goto(`${BASE_URL}/retail/pos`, { waitUntil: "domcontentloaded", timeout: TIMEOUT_MS });
    await page
      .waitForSelector('[aria-label="Retail checkout"]', { visible: true, timeout: TIMEOUT_MS })
      .catch(() => undefined);
    await settle(page);
    const state = await measure(page);
    const failures = check(viewport, state);
    const screenshot = path.join(OUTPUT_DIR, `${viewport.name}.png`);
    await page.screenshot({ path: screenshot, fullPage: false });
    report.cases.push({ viewport: viewport.name, state, screenshot, failures });
    report.failures.push(...failures);
  }
} finally {
  await browser.close();
}

report.finishedAt = new Date().toISOString();
await fs.writeFile(path.join(OUTPUT_DIR, "report.json"), JSON.stringify(report, null, 2) + "\n");
if (report.failures.length) {
  console.error("Retail POS layout verification failed:");
  for (const failure of report.failures) console.error(` - ${failure}`);
  process.exit(1);
}
console.log(`Retail POS layout verified at ${VIEWPORTS.map((viewport) => viewport.name).join(", ")}.`);
