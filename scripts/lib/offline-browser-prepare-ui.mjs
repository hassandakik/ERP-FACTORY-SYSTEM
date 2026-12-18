/**
 * Drives the Prepare-for-offline UI for scripts/verify-offline-normal-route-browser.mjs
 * (VERIFY_OFFLINE_PREP_UI=1): selects every exact scope, prepares, proves a
 * cancelled second run keeps the first ledger, and waits for the final run.
 */
import assert from "node:assert/strict";

/** Selects and saves the exact preparation scope, prepares once, then cancels a second run. */
export async function runPreparationUi(page, passphrase, counters) {
  await page.click('[data-testid="offline-read-preparation"]');
  await page.waitForSelector('#offline-vault-passphrase');
  await page.evaluate(() => {
    const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save Daybook for an exact date range"));
    const checkbox = label?.querySelector('input[type="checkbox"]');
    if (!(checkbox instanceof HTMLInputElement)) throw new Error("OFFLINE_DAYBOOK_SCOPE_CHECKBOX_MISSING");
    if (!checkbox.checked) checkbox.click();
  });
  await page.waitForFunction(() => {
    const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save Daybook for an exact date range"));
    const checkbox = label?.querySelector('input[type="checkbox"]');
    return checkbox instanceof HTMLInputElement && checkbox.checked;
  });
  await page.evaluate(() => {
    for (const name of ["Containers", "Accounts", "Parties", "POS Customers"]) {
      const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes(`Save ${name}`));
      const checkbox = label?.querySelector('input[type="checkbox"]');
      if (!(checkbox instanceof HTMLInputElement)) throw new Error(`OFFLINE_SINGLE_CAPTURE_CHECKBOX_MISSING:${name}`);
      if (!checkbox.checked) checkbox.click();
    }
    const price = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Price List location ID"))?.querySelector("input");
    if (!(price instanceof HTMLInputElement)) throw new Error("OFFLINE_PRICE_LIST_LOCATION_MISSING");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(price, "61");
    price.dispatchEvent(new Event("input", { bubbles: true }));
    price.dispatchEvent(new Event("change", { bubbles: true }));
    const combined = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Combined Inventory"))?.querySelector('input[type="checkbox"]');
    if (!(combined instanceof HTMLInputElement)) throw new Error("OFFLINE_COMBINED_INVENTORY_CHECKBOX_MISSING");
    if (!combined.checked) combined.click();
    const netDate = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Net Position as-of date"))?.querySelector("input");
    if (!(netDate instanceof HTMLInputElement)) throw new Error("OFFLINE_NET_POSITION_DATE_MISSING");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(netDate, "2026-12-11");
    netDate.dispatchEvent(new Event("input", { bubbles: true }));
    netDate.dispatchEvent(new Event("change", { bubbles: true }));
    for (const [text, value] of [["Net Profit start date", "2026-12-01"], ["Net Profit end date", "2026-12-11"]]) {
      const input = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes(text))?.querySelector("input");
      if (!(input instanceof HTMLInputElement)) throw new Error(`OFFLINE_NET_PROFIT_DATE_MISSING:${text}`);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const opening = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save Opening Stock summary and grouped detail"))?.querySelector('input[type="checkbox"]');
    if (!(opening instanceof HTMLInputElement)) throw new Error("OFFLINE_OPENING_STOCK_CHECKBOX_MISSING");
    if (!opening.checked) opening.click();
    const openingLocations = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Opening Stock location IDs"))?.querySelector("input");
    if (!(openingLocations instanceof HTMLInputElement)) throw new Error("OFFLINE_OPENING_STOCK_LOCATIONS_MISSING");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(openingLocations, "61");
    openingLocations.dispatchEvent(new Event("input", { bubbles: true }));
    openingLocations.dispatchEvent(new Event("change", { bubbles: true }));
    for (const labelText of ["Save exact Supplier Profit", "Save exact Sales Comparison", "Save exact Sales Summary", "Save exact Stock Transfer History", "Save exact Stock & Sales summary", "Save exact active-company Item Market", "Save exact Stock Query page", "Save exact Offload Search", "Save exact Location Stock Movements month", "Save exact Account Monthly Summary", "Save exact Account Period Summary", "Save exact POS Daybook day"]) {
      const checkbox = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes(labelText))?.querySelector('input[type="checkbox"]');
      if (!(checkbox instanceof HTMLInputElement)) throw new Error(`OFFLINE_REPORT_CHECKBOX_MISSING:${labelText}`);
      if (!checkbox.checked) checkbox.click();
    }
  });
  await page.waitForFunction(() => document.body.innerText.includes("Supplier ID") && document.body.innerText.includes("Company codes (comma-separated)") && document.body.innerText.includes("Sales Summary search") && document.body.innerText.includes("Transfer History start date") && document.body.innerText.includes("Stock & Sales search") && document.body.innerText.includes("Item Market search") && document.body.innerText.includes("Stock Query page") && document.body.innerText.includes("Offload search") && document.body.innerText.includes("Movement location ID") && document.body.innerText.includes("Monthly summary account ID") && document.body.innerText.includes("Period summary account ID") && document.body.innerText.includes("Permitted POS location ID"));
  await page.evaluate(() => {
    const values = [["Supplier ID", "2"], ["Supplier Profit start date", "2026-12-01"], ["Supplier Profit end date", "2026-12-11"], ["Company codes (comma-separated)", "SYN,TWO"], ["Comparison start date", "2026-12-01"], ["Comparison end date", "2026-12-11"], ["Sales Summary start date", "2026-12-01"], ["Sales Summary end date", "2026-12-11"], ["Sales Summary search", "fabric"], ["Sales Summary location IDs", "61"], ["Sales Summary stock group IDs", "91"], ["Transfer History start date", "2026-12-01"], ["Transfer History end date", "2026-12-11"], ["Stock & Sales start date", "2026-12-01"], ["Stock & Sales end date", "2026-12-11"], ["Stock & Sales location IDs", "61"], ["Stock & Sales stock group IDs", "91"], ["Stock & Sales search", "fabric"], ["Item Market start date", "2026-12-01"], ["Item Market end date", "2026-12-11"], ["Item Market stock group names", "Cloth"], ["Item Market search", "fabric"], ["Stock Query page", "1"], ["Stock Query search", "fabric"], ["Offload search", "fabric"], ["Movement location ID", "61"], ["Movement stock item ID", "41"], ["Movement year", "2026"], ["Movement month", "12"], ["Monthly summary account ID", "12"], ["Calendar year", "2026"], ["Period summary account ID", "12"], ["Permitted POS location ID", "61"], ["POS Daybook date", "2026-12-11"]];
    for (const [text, value] of values) {
      const input = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes(text))?.querySelector("input");
      if (!(input instanceof HTMLInputElement)) throw new Error(`OFFLINE_REPORT_INPUT_MISSING:${text}`);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const grouping = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Sales Summary grouping"))?.querySelector("select");
    const profit = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Sales Summary profit filter"))?.querySelector("select");
    const merge = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Merge cash and credit sales"))?.querySelector('input[type="checkbox"]');
    if (!(grouping instanceof HTMLSelectElement) || !(profit instanceof HTMLSelectElement) || !(merge instanceof HTMLInputElement)) throw new Error("OFFLINE_SALES_SUMMARY_FILTER_MISSING");
    grouping.value = "monthly"; grouping.dispatchEvent(new Event("change", { bubbles: true }));
    profit.value = "positive"; profit.dispatchEvent(new Event("change", { bubbles: true }));
    if (!merge.checked) merge.click();
    const stockSalesGrouping = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Stock & Sales grouping"))?.querySelector("select");
    if (!(stockSalesGrouping instanceof HTMLSelectElement)) throw new Error("OFFLINE_STOCK_SALES_GROUPING_MISSING");
    stockSalesGrouping.value = "monthly"; stockSalesGrouping.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.evaluate(() => {
    const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Sales Detail pages"));
    const checkbox = label?.querySelector('input[type="checkbox"]');
    if (!(checkbox instanceof HTMLInputElement)) throw new Error("OFFLINE_SALES_DETAIL_SCOPE_CHECKBOX_MISSING");
    if (!checkbox.checked) checkbox.click();
  });
  await page.waitForFunction(() => {
    const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Sales Detail pages"));
    return label?.querySelector('input[type="checkbox"]') instanceof HTMLInputElement && label.querySelector('input[type="checkbox"]').checked;
  });
  await page.evaluate(() => {
    const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Inventory pages"));
    const checkbox = label?.querySelector('input[type="checkbox"]');
    if (!(checkbox instanceof HTMLInputElement)) throw new Error("OFFLINE_INVENTORY_SCOPE_CHECKBOX_MISSING");
    if (!checkbox.checked) checkbox.click();
  });
  await page.evaluate(() => {
    const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Stock Items pages"));
    const checkbox = label?.querySelector('input[type="checkbox"]');
    if (!(checkbox instanceof HTMLInputElement)) throw new Error("OFFLINE_STOCK_ITEMS_SCOPE_CHECKBOX_MISSING");
    if (!checkbox.checked) checkbox.click();
  });
  await page.waitForFunction(() => {
    const label = [...document.querySelectorAll("label")].find((item) => item.textContent?.includes("Save complete Stock Items pages"));
    const checkbox = label?.querySelector('input[type="checkbox"]');
    return checkbox instanceof HTMLInputElement && checkbox.checked;
  });
  await page.evaluate(() => {
    const save = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === "Save preparation scope");
    if (!(save instanceof HTMLButtonElement)) throw new Error("OFFLINE_SCOPE_SAVE_MISSING");
    save.click();
  });
  await page.waitForFunction(() => document.body.innerText.includes("Exact preparation scope saved."));
  const selectedPreparation = await page.evaluate(() => [...Array(localStorage.length)].map((_, index) => {
    const key = localStorage.key(index); return key?.startsWith("erp:offline-preparation-selections:") ? localStorage.getItem(key) : null;
  }).find(Boolean));
  assert.deepEqual(
    [JSON.parse(selectedPreparation || "null")?.stockItems?.enabled, JSON.parse(selectedPreparation || "null")?.inventory?.enabled, JSON.parse(selectedPreparation || "null")?.salesDetail?.enabled, JSON.parse(selectedPreparation || "null")?.singleCapture?.priceListLocationId, JSON.parse(selectedPreparation || "null")?.singleCapture?.combinedInventory, JSON.parse(selectedPreparation || "null")?.singleCapture?.netPositionToDate, JSON.parse(selectedPreparation || "null")?.singleCapture?.netProfitStartDate, JSON.parse(selectedPreparation || "null")?.singleCapture?.netProfitEndDate, JSON.parse(selectedPreparation || "null")?.singleCapture?.salesSummary, JSON.parse(selectedPreparation || "null")?.singleCapture?.openingStockLocationIds, JSON.parse(selectedPreparation || "null")?.singleCapture?.transferHistory, JSON.parse(selectedPreparation || "null")?.singleCapture?.stockInSales, JSON.parse(selectedPreparation || "null")?.singleCapture?.itemMarket, JSON.parse(selectedPreparation || "null")?.singleCapture?.stockQueryPage, JSON.parse(selectedPreparation || "null")?.singleCapture?.offloadSearch, JSON.parse(selectedPreparation || "null")?.singleCapture?.locationStockMovements, JSON.parse(selectedPreparation || "null")?.singleCapture?.ledgerMonthly, JSON.parse(selectedPreparation || "null")?.singleCapture?.ledgerPeriod, JSON.parse(selectedPreparation || "null")?.singleCapture?.posDaybook],
    [true, true, true, 61, true, "2026-12-11", "2026-12-01", "2026-12-11", { startDate: "2026-12-01", endDate: "2026-12-11", grouping: "monthly", mergeView: true, profitFilter: "positive", search: "fabric", locationIds: [61], stockGroupIds: [91] }, [61], { startDate: "2026-12-01", endDate: "2026-12-11" }, { startDate: "2026-12-01", endDate: "2026-12-11", grouping: "monthly", locationIds: [61], stockGroupIds: [91], search: "fabric" }, { startDate: "2026-12-01", endDate: "2026-12-11", stockGroupNames: ["Cloth"], search: "fabric" }, { page: 1, pageSize: 100, search: "fabric" }, "fabric", { locationId: 61, stockItemId: 41, year: 2026, month: 12 }, { accountId: 12, year: 2026 }, { accountId: 12, year: 2026, month: 12 }, { locationId: 61, date: "2026-12-11" }],
    `OFFLINE_PAGE_SELECTION_NOT_SAVED:${selectedPreparation}`
  );
  await page.type('#offline-vault-passphrase', passphrase);
  await page.click('[data-testid="button-prepare-offline"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared offline scopes"), { timeout: 30000 });
  const firstLedger = await page.evaluate(() => document.body.innerText.includes("Inventory levels") && document.body.innerText.includes("complete"));
  assert.equal(firstLedger, true, "OFFLINE_PREP_UI_LEDGER_MISSING");
  const stockDeadline = Date.now() + 15000;
  while (counters.inventoryPrepareRequests < 1 && Date.now() < stockDeadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  while (counters.stockItemsPrepareRequests < 1 && Date.now() < stockDeadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  while (counters.salesDetailPrepareRequests < 1 && Date.now() < stockDeadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  while (counters.singleCapturePrepareRequests < 22 && Date.now() < stockDeadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  assert.equal(counters.daybookPrepareRequests, 1, "OFFLINE_DAYBOOK_PREP_REQUEST_MISSING");
  assert.equal(counters.inventoryPrepareRequests, 1, "OFFLINE_INVENTORY_PREP_REQUEST_MISSING");
  assert.equal(counters.stockItemsPrepareRequests, 1, `OFFLINE_STOCK_ITEMS_PREP_REQUEST_MISSING:${await page.evaluate(() => document.body.innerText.slice(-1200))}`);
  assert.equal(counters.salesDetailPrepareRequests, 1, "OFFLINE_SALES_DETAIL_PREP_REQUEST_MISSING");
  assert.ok(counters.singleCapturePrepareRequests >= 22, `OFFLINE_SINGLE_CAPTURE_PREP_REQUESTS_MISSING:${await page.evaluate(() => document.body.innerText.slice(-1800))}`);
  const firstLedgerText = await page.$eval('[aria-label="Prepared offline scopes"]', (element) => element.textContent);
  await page.waitForFunction(() => {
    const prepare = document.querySelector('[data-testid="button-prepare-offline"]');
    const cancel = [...document.querySelectorAll("button")].some((item) => item.textContent?.includes("Cancel preparation"));
    return prepare instanceof HTMLButtonElement && !prepare.disabled && prepare.textContent?.includes("Update offline data") && !cancel;
  });
  await page.type('#offline-vault-passphrase', passphrase);
  await page.click('[data-testid="button-prepare-offline"]');
  const secondRunDeadline = Date.now() + 10000;
  while (counters.prepareGeneration < 2 && Date.now() < secondRunDeadline) {
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  }
  assert.equal(counters.prepareGeneration, 2, "OFFLINE_PREP_UI_SECOND_RUN_NOT_IN_FLIGHT");
  const cancelled = await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.includes("Cancel preparation"));
    if (!(button instanceof HTMLButtonElement)) return false;
    button.click();
    return true;
  });
  assert.equal(cancelled, true, "OFFLINE_PREP_UI_CANCEL_MISSING");
  await page.waitForFunction(() => document.body.innerText.includes("previous valid offline data was kept"));
  await page.type('#offline-vault-passphrase', passphrase);
  await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === "Unlock prepared data");
    if (!(button instanceof HTMLButtonElement)) throw new Error("OFFLINE_PREP_UI_UNLOCK_MISSING");
    button.click();
  });
  await page.waitForSelector('[aria-label="Prepared offline scopes"]');
  assert.equal(await page.$eval('[aria-label="Prepared offline scopes"]', (element) => element.textContent), firstLedgerText);
}

/** Prepares again after seeding and waits until every scope's final request was served. */
export async function awaitFinalPreparation(page, passphrase, counters) {
  await page.type('#offline-vault-passphrase', passphrase);
  await page.click('[data-testid="button-prepare-offline"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared offline scopes"), { timeout: 30000 });
  const deadline = Date.now() + 30000;
  while (counters.daybookPrepareRequests < 2 && Date.now() < deadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  assert.equal(counters.daybookPrepareRequests, 2, "OFFLINE_DAYBOOK_FINAL_PREP_REQUEST_MISSING");
  while (counters.inventoryPrepareRequests < 2 && Date.now() < deadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  assert.equal(counters.inventoryPrepareRequests, 2, "OFFLINE_INVENTORY_FINAL_PREP_REQUEST_MISSING");
  while (counters.stockItemsPrepareRequests < 2 && Date.now() < deadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  assert.equal(counters.stockItemsPrepareRequests, 2, "OFFLINE_STOCK_ITEMS_FINAL_PREP_REQUEST_MISSING");
  while (counters.salesDetailPrepareRequests < 2 && Date.now() < deadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  assert.equal(counters.salesDetailPrepareRequests, 2, "OFFLINE_SALES_DETAIL_FINAL_PREP_REQUEST_MISSING");
  while (counters.singleCapturePrepareRequests < 44 && Date.now() < deadline) await new Promise((resolveDelay) => setTimeout(resolveDelay, 25));
  assert.ok(counters.singleCapturePrepareRequests >= 44, `OFFLINE_SINGLE_CAPTURE_FINAL_PREP_REQUESTS_MISSING:${counters.singleCapturePrepareRequests}`);
  await page.waitForFunction(() => {
    const prepare = document.querySelector('[data-testid="button-prepare-offline"]');
    return prepare instanceof HTMLButtonElement && !prepare.disabled && prepare.textContent?.includes("Update offline data");
  }, { timeout: 30000 });
  const finalPreparationText = await page.evaluate(() => document.body.innerText.slice(-2200));
  assert.doesNotMatch(finalPreparationText, /Preparation failed|capture invalid|not published/i, `OFFLINE_FINAL_PREP_FAILED:${finalPreparationText}`);
}
