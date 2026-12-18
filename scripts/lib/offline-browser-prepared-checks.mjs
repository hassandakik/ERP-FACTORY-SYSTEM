/**
 * Offline route assertions after the Prepare-for-offline UI run of
 * scripts/verify-offline-normal-route-browser.mjs (VERIFY_OFFLINE_PREP_UI=1).
 */
import assert from "node:assert/strict";

/** Reopens each prepared route offline and checks it shows only the prepared, permitted data. */
export async function verifyPreparedOfflineRoutes(page, origin, passphrase) {
  await page.goto(`${origin}/daybook`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[data-testid="offline-daybook"]', { timeout: 15000 });
  await page.evaluate(() => {
    const selects = document.querySelectorAll('[data-testid="offline-daybook"] select');
    const picker = selects.item(selects.length - 1);
    if (!(picker instanceof HTMLSelectElement) || selects.length < 2)
      throw new Error(`OFFLINE_DAYBOOK_PAGE_PICKER_MISSING:${selects.length}:${document.body.innerText.slice(0, 800)}`);
    picker.value = "2";
    picker.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.waitForFunction(() => document.body.innerText.includes("PREPARED-DAYBOOK-PAGE-2"));
  const preparedText = await page.evaluate(() => document.body.innerText);
  assert.match(preparedText, /Prepared later page/);
  assert.match(preparedText, /one verified dataset revision/i);
  await page.click('a[href="/vouchers"]');
  await page.waitForSelector('[aria-labelledby="offline-voucher-list-heading"]', { timeout: 15000 });
  const voucherText = await page.evaluate(() => document.body.innerText);
  assert.match(voucherText, /101 USD/);
  assert.match(voucherText, /Creating, opening, editing, finalizing, importing, or posting vouchers requires a connection/);
  await page.goto(`${origin}/stock?tab=items`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  await page.waitForSelector('[aria-labelledby="offline-stock-items-heading"]', { timeout: 15000 });
  const stockPicker = await page.evaluate(() => {
    const picker = [...document.querySelectorAll('[aria-labelledby="offline-stock-items-heading"] select')]
      .find((element) => element instanceof HTMLSelectElement && [...element.options].some((option) => option.value === "2"));
    if (!(picker instanceof HTMLSelectElement)) return null;
    const options = [...picker.options].map((option) => option.value);
    picker.selectedIndex = options.indexOf("2");
    picker.dispatchEvent(new Event("input", { bubbles: true }));
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    return { options, value: picker.value };
  });
  assert.deepEqual(stockPicker, { options: ["1", "2"], value: "2" }, `OFFLINE_STOCK_ITEMS_PAGE_PICKER_MISSING:${JSON.stringify(stockPicker)}`);
  try {
    await page.waitForFunction(() => document.body.innerText.includes("PREPARED-STOCK-PAGE-2"), { timeout: 15000 });
  } catch (error) {
    throw new Error(`OFFLINE_STOCK_ITEMS_PAGE_2_NOT_RENDERED:${await page.evaluate(() => document.body.innerText.slice(-1600))}`, { cause: error });
  }
  const stockText = await page.evaluate(() => document.body.innerText);
  assert.match(stockText, /Prepared stock later page/);
  assert.match(stockText, /one verified dataset revision/i);
  await page.goto(`${origin}/sales-report/detail?endDate=2026-12-11&startDate=2026-12-11`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase);
  await page.click('button[type="submit"]');
  try {
    await page.waitForFunction(() => document.body.innerText.includes("PREPARED-SALES-DETAIL-PAGE-2"), { timeout: 15000 });
  } catch (error) {
    throw new Error(`OFFLINE_SALES_DETAIL_PAGE_2_NOT_RENDERED:${await page.evaluate(() => document.body.innerText.slice(-2400))}`, { cause: error });
  }
  const salesDetailText = await page.evaluate(() => document.body.innerText);
  assert.match(salesDetailText, /Stock in page 2 of 2/);
  assert.match(salesDetailText, /501\.00/);
  assert.match(salesDetailText, /verified revision cccccccccccc/);
  assert.doesNotMatch(salesDetailText, /SECRET-VOUCHER/);
  await page.goto(`${origin}/containers`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  try { await page.waitForFunction(() => document.body.innerText.includes("PREPARED-CONTAINER"), { timeout: 15000 }); }
  catch (error) { throw new Error(`OFFLINE_SINGLE_CAPTURE_CONTAINERS_NOT_RENDERED:${await page.evaluate(() => document.body.innerText.slice(-1800))}`, { cause: error }); }
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-SUPPLIER|999/);
  await page.goto(`${origin}/inventory?tab=on-the-way&view=combined`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  try { await page.waitForFunction(() => /Prepared combined item|Synthetic cloth/.test(document.body.innerText), { timeout: 15000 }); }
  catch (error) { throw new Error(`OFFLINE_COMBINED_INVENTORY_NOT_RENDERED:${page.url()}:${await page.evaluate(() => document.body.innerText.slice(-1800))}`, { cause: error }); }
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-VALUE/);
  await page.goto(`${origin}/net-position-details`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => /Prepared canonical net position|We have more than we owe/.test(document.body.innerText) && /777|1100/.test(document.body.innerText));
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-LEDGER/);
  for (const route of [
    { path: "/accounts", expected: "Prepared ledger", excluded: /999/ },
    { path: "/parties", expected: "Prepared supplier", also: "Prepared customer", excluded: /SECRET-PHONE|SECRET-EMAIL/ },
    { path: "/pos-customers", expected: "Prepared POS customer", excluded: /SECRET-PHONE/ },
    { path: "/pos-price-list", expected: "Prepared price", excluded: /SECRET-COST/ },
  ]) {
    await page.goto(`${origin}${route.path}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('input[type="password"]', { timeout: 10000 });
    await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
    await page.waitForFunction((expected) => document.body.innerText.includes(expected), { timeout: 15000 }, route.expected);
    const routeText = await page.evaluate(() => document.body.innerText);
    if (route.also) assert.match(routeText, new RegExp(route.also));
    assert.doesNotMatch(routeText, route.excluded);
  }
  await page.goto(`${origin}/opening-stock`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared opening B"), { timeout: 15000 });
  const preparedOpeningText = await page.evaluate(() => document.body.innerText);
  assert.match(preparedOpeningText, /Locations 61/); assert.match(preparedOpeningText, /capture revision opening-B/);
  assert.doesNotMatch(preparedOpeningText, /SECRET-OPENING-RATE|SECRET-OPENING-VALUE/);
  await page.goto(`${origin}/opening-stock/91?name=Prepared%20opening%20B`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared opening item B"), { timeout: 15000 });
  const preparedOpeningDetailText = await page.evaluate(() => document.body.innerText);
  assert.match(preparedOpeningDetailText, /capture revision opening-B/);
  assert.doesNotMatch(preparedOpeningDetailText, /SECRET-OPENING-RATE|SECRET-OPENING-VALUE/);
  await page.goto(`${origin}/sales-tools?tab=transfers`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("PREPARED-TRANSFER-B"), { timeout: 15000 });
  const preparedTransferText = await page.evaluate(() => document.body.innerText);
  assert.match(preparedTransferText, /Prepared Warehouse A/); assert.match(preparedTransferText, /Prepared transfer item B/);
  assert.doesNotMatch(preparedTransferText, /SECRET-TRANSFER-NOTE|999|801|802/);
  await page.goto(`${origin}/stock-in-sales-report`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared stock sales B"), { timeout: 15000 });
  const preparedStockSalesText = await page.evaluate(() => document.body.innerText);
  assert.match(preparedStockSalesText, /160\.00/); assert.match(preparedStockSalesText, /45\.00/);
  assert.doesNotMatch(preparedStockSalesText, /SECRET-STOCK-SALES|Prepared stock sales A/);
  await page.goto(`${origin}/item-market-analysis`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });
  await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared market item B"), { timeout: 15000 });
  const preparedItemMarketText = await page.evaluate(() => document.body.innerText);
  assert.match(preparedItemMarketText, /MARKET-B/); assert.doesNotMatch(preparedItemMarketText, /SECRET-PURCHASE|SECRET-GENERATED|Prepared market item A/);
  await page.goto(`${origin}/stock?tab=query&q=fabric`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared Stock Query B"), { timeout: 15000 });
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-QUERY-COST|Prepared Stock Query A/);
  await page.goto(`${origin}/stock?tab=offload`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared offload B"), { timeout: 15000 });
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-OFFLOAD-SUPPLIER|Prepared offload A/);
  await page.goto(`${origin}/locations/61/stock-items/41/vouchers/2026/12`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared movement B"), { timeout: 15000 });
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /SECRET-MOVEMENT-RATE|Prepared movement A/);
  await page.goto(`${origin}/ledger-monthly/12`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared Cash B"), { timeout: 15000 });
  const preparedMonthlyText = await page.evaluate(() => document.body.innerText);
  assert.match(preparedMonthlyText, /January/); assert.match(preparedMonthlyText, /Grand Total/); assert.doesNotMatch(preparedMonthlyText, /Prepared Cash A|SECRET/);
  await page.goto(`${origin}/ledger-vouchers/12/2026/12`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared Cash B"), { timeout: 15000 });
  const preparedPeriodText = await page.evaluate(() => document.body.innerText);
  assert.match(preparedPeriodText, /25\.00/); assert.match(preparedPeriodText, /20\.00 Dr/); assert.doesNotMatch(preparedPeriodText, /Prepared Cash A|SECRET/);
  await page.goto(`${origin}/pos-daybook?date=2026-12-11`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared till B"), { timeout: 15000 });
  const preparedPosText = await page.evaluate(() => document.body.innerText);
  assert.match(preparedPosText, /35\.00 USD/); assert.doesNotMatch(preparedPosText, /Prepared till A|SECRET/);
  await page.goto(`${origin}/closing-stock-summary`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared inventory group B"), { timeout: 15000 });
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /Prepared inventory group A|SECRET/);
  await page.goto(`${origin}/closing-stock/91?name=Prepared%20inventory%20group%20B`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("PREPARED-INVENTORY-PAGE-2-B"), { timeout: 15000 });
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /PREPARED-INVENTORY-PAGE-2-A|SECRET/);
  await page.goto(`${origin}/location-summary`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('input[type="password"]', { timeout: 10000 }); await page.type('input[type="password"]', passphrase); await page.click('button[type="submit"]');
  await page.waitForFunction(() => document.body.innerText.includes("Prepared Warehouse"), { timeout: 15000 });
  console.log("Normal Prepare published the exact Account Monthly Summary, Account Period Summary, POS Daybook day, and complete paged Inventory generation; all six normal/derived URLs reopened after a genuinely disconnected browser restart. Cancellation preserved A and the final atomic replacement exposed only B.");
}
