#!/usr/bin/env node

/**
 * Automated accessibility scan of the running app in a real browser (axe-core).
 *
 * The jsdom suite (tests/ui/axe-*.test.tsx) checks component semantics but has no
 * layout, so it cannot check colour contrast, target size or scrollable-region focus.
 * This script injects the same axe-core build into Chromium and scans:
 *
 *   - the login page, unauthenticated, in light and dark at phone and desktop sizes;
 *   - authenticated routes in each workspace (ERP, Factory, Properties, Supplier
 *     Partner), in light and dark, at phone and desktop sizes;
 *   - one RTL (Arabic) pass of the login page and the first route of each workspace.
 *
 * Every WCAG 2.0/2.1/2.2 A and AA rule runs. A violation fails the run unless it is
 * recorded in config/axe-browser-baseline.json, a ratchet that may only shrink:
 * an entry that no longer reproduces is reported as stale so it can be deleted.
 *
 * Usage (against a running build with the disposable Phase 9 browser fixture):
 *
 *   ERP_SMOKE_BASE_URL=http://127.0.0.1:5000 \
 *   ERP_SMOKE_USERNAME=... ERP_SMOKE_PASSWORD=... \
 *   node scripts/verify-axe-browser-scan.mjs
 *
 * Optional:
 *   ERP_AXE_ROUTES        Comma-separated authenticated routes (uses the ERP company)
 *   ERP_AXE_VIEWPORTS     Comma-separated viewport names (phone, desktop)
 *   ERP_AXE_THEMES        Comma-separated themes (light, dark)
 *   ERP_AXE_SKIP_RTL      1 skips the Arabic pass
 *   ERP_AXE_OUTPUT_DIR    Report directory (default artifacts/ux-regression-browser/axe)
 *   ERP_AXE_BASELINE      Baseline file (default config/axe-browser-baseline.json)
 *   ERP_AXE_WRITE_BASELINE 1 rewrites the baseline from this run (review the diff!)
 *   ERP_AXE_CHROME_PATH   Chrome/Chromium executable (default: Puppeteer's browser)
 *   ERP_SMOKE_REQUIRE_AUTHENTICATED 1 fails instead of skipping when no credentials are set
 */

import fs from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import puppeteer from "puppeteer";

import { awaitAuthenticatedShell, signInWithOneRetry, watchSignInResponses } from "./lib/browser-smoke-signin.mjs";

const require = createRequire(import.meta.url);
const AXE_SOURCE_PATH = require.resolve("axe-core/axe.min.js");

const BASE_URL = (process.env.ERP_SMOKE_BASE_URL || "http://127.0.0.1:5000").replace(/\/$/, "");
const USERNAME = process.env.ERP_SMOKE_USERNAME || "";
const PASSWORD = process.env.ERP_SMOKE_PASSWORD || "";
const REQUIRE_AUTHENTICATED = process.env.ERP_SMOKE_REQUIRE_AUTHENTICATED === "1";
const TIMEOUT_MS = Number(process.env.ERP_SMOKE_TIMEOUT_MS || 45_000);
const OUTPUT_DIR = path.resolve(process.env.ERP_AXE_OUTPUT_DIR || "artifacts/ux-regression-browser/axe");
const BASELINE_PATH = path.resolve(process.env.ERP_AXE_BASELINE || "config/axe-browser-baseline.json");
const WRITE_BASELINE = process.env.ERP_AXE_WRITE_BASELINE === "1";
const SKIP_RTL = process.env.ERP_AXE_SKIP_RTL === "1";
const CHROME_PATH = process.env.ERP_AXE_CHROME_PATH || undefined;

const LANGUAGE_STORAGE_KEY = "erp.application-language";
const LANGUAGE_COOKIE = "erp_application_language";
const LANGUAGE_EVENT = "erp:application-language-change";

export const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const ALL_VIEWPORTS = [
  { name: "phone", width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: "desktop", width: 1440, height: 900, isMobile: false, hasTouch: false },
];
const ALL_THEMES = ["light", "dark"];

const DEFAULT_ROUTE_GROUPS = [
  {
    workspace: "erp",
    companyCode: "PHASE9-ERP",
    routes: ["/tracking", "/daybook", "/accounts", "/vouchers", "/stock?tab=items", "/inventory?tab=by-location", "/pos"],
  },
  {
    workspace: "factory",
    companyCode: "PHASE9-FACTORY",
    routes: ["/factory/production-report", "/factory/daybook", "/factory/location-inventory", "/factory/containers-hub"],
  },
  {
    workspace: "properties",
    companyCode: "PHASE9-PROPERTIES",
    routes: ["/properties/daybook", "/properties/accounts", "/properties/vouchers"],
  },
  {
    workspace: "supplier-partner",
    companyCode: "PHASE9-SP",
    routes: ["/sp/reports", "/sp/setup"],
  },
];

function listFromEnv(name) {
  return (process.env[name] || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function pick(all, requested, key = (item) => item) {
  if (requested.length === 0) return all;
  const chosen = all.filter((item) => requested.includes(key(item)));
  const unknown = requested.filter((value) => !all.some((item) => key(item) === value));
  if (unknown.length) throw new Error(`Unknown value(s): ${unknown.join(", ")}`);
  return chosen;
}

const VIEWPORTS = pick(ALL_VIEWPORTS, listFromEnv("ERP_AXE_VIEWPORTS"), (viewport) => viewport.name);
const THEMES = pick(ALL_THEMES, listFromEnv("ERP_AXE_THEMES"));
const requestedRoutes = listFromEnv("ERP_AXE_ROUTES").map((route) => (route.startsWith("/") ? route : `/${route}`));
const ROUTE_GROUPS = requestedRoutes.length
  ? [{ workspace: "erp", companyCode: "PHASE9-ERP", routes: requestedRoutes }]
  : DEFAULT_ROUTE_GROUPS;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A stable identity for one violating element: rule + route + a selector with
 * volatile parts (React ids, nth-child counters on data rows) removed. Theme and
 * viewport are deliberately not part of it, so one baseline entry covers a defect
 * wherever it shows.
 */
export function fingerprint(ruleId, route, target) {
  const selector = (Array.isArray(target) ? target.flat(Infinity).join(" ") : String(target))
    .replace(/#radix-[^\s>.:[\]]+/g, "#radix")
    .replace(/:r[0-9a-z]+:/gi, ":r:")
    .replace(/«r[0-9a-z]+»/gi, "«r»")
    .replace(/\\:r[0-9a-z]+\\:/gi, "\\:r\\:")
    .replace(/:nth-child\(\d+\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return `${ruleId} | ${new URL(route, "http://x").pathname} | ${selector}`;
}

async function waitForSettledUi(page) {
  await page
    .waitForNetworkIdle({ idleTime: 500, concurrency: 1, timeout: Math.min(TIMEOUT_MS, 6_000) })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts?.ready).catch(() => undefined);
  await sleep(600);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function applyTheme(page, theme) {
  await page.evaluate((nextTheme) => {
    window.localStorage.setItem("theme", nextTheme);
    document.documentElement.classList.remove("light", "dark");
    document.documentElement.classList.add(nextTheme);
    document.documentElement.style.colorScheme = nextTheme;
  }, theme);
  // Let transitions on theme-dependent colours finish before measuring contrast.
  await sleep(400);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function applyLanguage(page, language) {
  await page.evaluate(
    ({ storageKey, cookieName, eventName, nextLanguage }) => {
      window.localStorage.setItem(storageKey, nextLanguage);
      document.cookie = `${cookieName}=${nextLanguage}; Path=/; Max-Age=31536000; SameSite=Lax`;
      window.dispatchEvent(new CustomEvent(eventName, { detail: nextLanguage }));
    },
    { storageKey: LANGUAGE_STORAGE_KEY, cookieName: LANGUAGE_COOKIE, eventName: LANGUAGE_EVENT, nextLanguage: language }
  );
  await waitForSettledUi(page);
}

async function runAxe(page) {
  const injected = await page.evaluate(() => typeof window.axe !== "undefined");
  if (!injected) await page.addScriptTag({ path: AXE_SOURCE_PATH });
  return page.evaluate(async (tags) => {
    // Disable animations so axe measures final colours, not mid-transition ones.
    const style = document.createElement("style");
    style.dataset.axeScan = "true";
    style.textContent = "*,*::before,*::after{transition:none!important;animation:none!important}";
    document.head.append(style);
    try {
      const result = await window.axe.run(document, {
        runOnly: { type: "tag", values: tags },
        resultTypes: ["violations"],
      });
      return result.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        help: violation.help,
        helpUrl: violation.helpUrl,
        tags: violation.tags.filter((tag) => tag.startsWith("wcag")),
        nodes: violation.nodes.map((node) => ({
          target: node.target,
          html: node.html.slice(0, 300),
          failureSummary: node.failureSummary,
        })),
      }));
    } finally {
      style.remove();
    }
  }, AXE_TAGS);
}

async function completeLanguageOnboarding(page) {
  const open = await page.evaluate(() => {
    const dialog = document.querySelector('[data-testid="language-onboarding-dialog"]');
    if (!(dialog instanceof HTMLElement)) return false;
    const style = window.getComputedStyle(dialog);
    return style.display !== "none" && style.visibility !== "hidden";
  });
  if (!open) return;
  await page.click('[data-testid="language-onboarding-en"]');
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="language-onboarding-continue"]')?.hasAttribute("disabled"),
    { timeout: TIMEOUT_MS }
  );
  await page.click('[data-testid="language-onboarding-continue"]');
  await page
    .waitForFunction(() => !document.querySelector('[data-testid="language-onboarding-dialog"]'), { timeout: TIMEOUT_MS })
    .catch(() => undefined);
}

async function signIn(page) {
  await signInWithOneRetry(async () => {
    await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded", timeout: TIMEOUT_MS });
    await page.waitForSelector('[data-testid="input-username"]', { visible: true, timeout: TIMEOUT_MS });
    await page.type('[data-testid="input-username"]', USERNAME);
    await page.type('[data-testid="input-password"]', PASSWORD);
    const watcher = watchSignInResponses(page);
    try {
      await page.click('[data-testid="button-login"]');
      await awaitAuthenticatedShell(
        watcher,
        page.waitForFunction(
          () => window.location.pathname !== "/login" && Boolean(document.getElementById("main-content")),
          { timeout: TIMEOUT_MS }
        )
      );
    } finally {
      watcher.stop();
    }
  }, "Accessibility scan sign-in");
  await waitForSettledUi(page);
  await completeLanguageOnboarding(page);
}

async function selectCompany(page, companyCode) {
  await page.evaluate(async (code) => {
    const companiesResponse = await fetch("/api/user/companies", { credentials: "include", cache: "no-store" });
    if (!companiesResponse.ok) throw new Error(`Company list failed (${companiesResponse.status})`);
    const companies = await companiesResponse.json();
    const match = Array.isArray(companies) ? companies.find((company) => company.companyCode === code) : undefined;
    const companyId = Number(match?.companyId);
    if (!Number.isInteger(companyId) || companyId <= 0) throw new Error(`Company ${code} is unavailable`);
    const switched = await fetch("/api/auth/set-company", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ companyId }),
    });
    if (!switched.ok) throw new Error(`Company switch failed (${switched.status})`);
    window.localStorage.setItem("selectedCompanyId", String(companyId));
  }, companyCode);
}

async function openRoute(page, route) {
  await page.goto(`${BASE_URL}${route}`, { waitUntil: "domcontentloaded", timeout: TIMEOUT_MS });
  await page.waitForFunction(
    () => Boolean(document.getElementById("main-content")),
    { timeout: TIMEOUT_MS }
  );
  await waitForSettledUi(page);
  await completeLanguageOnboarding(page);
  const landed = new URL(page.url());
  const expected = new URL(route, BASE_URL);
  if (landed.pathname !== expected.pathname) {
    throw new Error(`${route} redirected to ${landed.pathname}${landed.search}`);
  }
}

async function readBaseline() {
  try {
    const parsed = JSON.parse(await fs.readFile(BASELINE_PATH, "utf8"));
    return new Set(Array.isArray(parsed.violations) ? parsed.violations : []);
  } catch (error) {
    if (error && error.code === "ENOENT") return new Set();
    throw error;
  }
}

async function main() {
  const baseline = await readBaseline();
  const cases = [];
  const errors = [];
  const seen = new Map(); // fingerprint -> first example

  const record = (label, route, violations) => {
    let count = 0;
    for (const violation of violations) {
      for (const node of violation.nodes) {
        const key = fingerprint(violation.id, route, node.target);
        count += 1;
        if (!seen.has(key)) {
          seen.set(key, { case: label, rule: violation.id, impact: violation.impact, help: violation.help, helpUrl: violation.helpUrl, wcag: violation.tags, ...node });
        }
      }
    }
    cases.push({ label, route, violations: count });
    console.log(`${count === 0 ? "PASS" : "SCAN"} ${label}: ${count} violating node(s)`);
  };

  const browser = await puppeteer.launch({
    headless: true,
    ...(CHROME_PATH ? { executablePath: CHROME_PATH } : {}),
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });

  try {
    // 1. Login page, signed out.
    const loginPage = await browser.newPage();
    await loginPage.setBypassServiceWorker(true);
    const loginLanguages = SKIP_RTL ? ["en"] : ["en", "ar"];
    for (const viewport of VIEWPORTS) {
      await loginPage.setViewport({ ...viewport, deviceScaleFactor: 1 });
      for (const language of loginLanguages) {
        await loginPage.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded", timeout: TIMEOUT_MS });
        await loginPage.waitForSelector('[data-testid="input-username"]', { visible: true, timeout: TIMEOUT_MS });
        await applyLanguage(loginPage, language);
        for (const theme of language === "en" ? THEMES : THEMES.slice(0, 1)) {
          await applyTheme(loginPage, theme);
          const label = `${viewport.name} ${theme} ${language} /login`;
          try {
            record(label, "/login", await runAxe(loginPage));
          } catch (error) {
            errors.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
      }
    }
    await loginPage.close();

    // 2. Authenticated workspaces.
    if (!USERNAME || !PASSWORD) {
      const message = "Authenticated routes skipped: set ERP_SMOKE_USERNAME and ERP_SMOKE_PASSWORD.";
      if (REQUIRE_AUTHENTICATED) errors.push(message);
      else console.warn(message);
    } else {
      const page = await browser.newPage();
      await page.setBypassServiceWorker(true);
      await page.setViewport({ ...VIEWPORTS[0], deviceScaleFactor: 1 });
      await signIn(page);
      await applyLanguage(page, "en");

      for (const group of ROUTE_GROUPS) {
        try {
          await selectCompany(page, group.companyCode);
        } catch (error) {
          errors.push(`${group.workspace}: ${error instanceof Error ? error.message : String(error)}`);
          continue;
        }
        for (const viewport of VIEWPORTS) {
          await page.setViewport({ ...viewport, deviceScaleFactor: 1 });
          for (const route of group.routes) {
            try {
              await openRoute(page, route);
            } catch (error) {
              errors.push(`${viewport.name} ${group.workspace} ${route}: ${error instanceof Error ? error.message : String(error)}`);
              continue;
            }
            for (const theme of THEMES) {
              await applyTheme(page, theme);
              const label = `${viewport.name} ${theme} en ${group.workspace} ${route}`;
              try {
                record(label, route, await runAxe(page));
              } catch (error) {
                errors.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
              }
            }
          }
        }

        if (!SKIP_RTL) {
          const route = group.routes[0];
          await page.setViewport({ ...VIEWPORTS[0], deviceScaleFactor: 1 });
          try {
            await openRoute(page, route);
            await applyLanguage(page, "ar");
            await applyTheme(page, THEMES[0]);
            const label = `${VIEWPORTS[0].name} ${THEMES[0]} ar ${group.workspace} ${route}`;
            record(label, route, await runAxe(page));
          } catch (error) {
            errors.push(`RTL ${group.workspace} ${route}: ${error instanceof Error ? error.message : String(error)}`);
          } finally {
            await applyLanguage(page, "en");
          }
        }
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }

  const found = [...seen.keys()].sort();
  const newViolations = found.filter((key) => !baseline.has(key));
  const stale = [...baseline].filter((key) => !seen.has(key)).sort();

  await fs.mkdir(OUTPUT_DIR, { recursive: true });
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    tags: AXE_TAGS,
    cases,
    errors,
    violations: found.map((key) => ({ fingerprint: key, baselined: baseline.has(key), ...seen.get(key) })),
    staleBaselineEntries: stale,
  };
  await fs.writeFile(path.join(OUTPUT_DIR, "axe-report.json"), `${JSON.stringify(report, null, 2)}\n`);

  if (WRITE_BASELINE) {
    await fs.writeFile(
      BASELINE_PATH,
      `${JSON.stringify(
        {
          description:
            "Known axe-core violations in the real-browser scan (scripts/verify-axe-browser-scan.mjs). Ratchet: entries may only be removed. Each entry is 'rule | route | selector'.",
          violations: found,
        },
        null,
        2
      )}\n`
    );
    console.log(`Baseline written with ${found.length} entr${found.length === 1 ? "y" : "ies"}: ${BASELINE_PATH}`);
  }

  console.log(`\nScanned ${cases.length} page states; ${found.length} distinct violation(s), ${newViolations.length} not in the baseline.`);

  for (const key of newViolations) {
    const example = seen.get(key);
    console.error(
      `\nFAIL [${example.impact}] ${example.rule}: ${example.help}\n  ${example.helpUrl}\n  seen in: ${example.case}\n  element: ${example.html}\n  ${String(example.failureSummary || "").replace(/\n/g, "\n  ")}\n  fingerprint: ${key}`
    );
  }
  for (const key of stale) console.warn(`STALE baseline entry (no longer reproduces; delete it): ${key}`);
  for (const error of errors) console.error(`ERROR ${error}`);

  if (cases.length === 0) {
    console.error("FAIL: no page state was scanned.");
    process.exitCode = 1;
  } else if (errors.length || (newViolations.length && !WRITE_BASELINE)) {
    process.exitCode = 1;
  } else {
    console.log("PASS: no accessibility violations outside the baseline.");
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
