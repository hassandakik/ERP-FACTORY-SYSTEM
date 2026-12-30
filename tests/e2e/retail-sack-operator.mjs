import assert from "node:assert/strict";
import path from "node:path";
import ExcelJS from "exceljs";

const intakePath = "/api/retail/sack-intake";

async function clickButton(page, name) {
  const button = await page.waitForFunction(
    (name) =>
      Array.from(document.querySelectorAll("button:enabled")).find(
        (element) =>
          element.checkVisibility() && (element.getAttribute("aria-label") || element.textContent.trim()) === name
      ),
    {},
    name
  );
  await button.asElement().press("Enter");
}

async function fill(page, name, value) {
  const selector = "::-p-aria([name=" + JSON.stringify(name) + '][role="textbox"])';
  await page.locator(selector).fill(value);
  assert.equal(await page.$eval(selector, (element) => element.value), value, name + " before saving");
}

async function select(page, label, id) {
  const selector = "::-p-aria([name=" + JSON.stringify(label) + '][role="combobox"])';
  const element = await page.waitForSelector(selector, { visible: true });
  await element.waitForSelector('option[value="' + id + '"]');
  await element.select(String(id));
}

async function postFromUi(page, url, click) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === url),
    click(),
  ]).catch((error) => {
    throw new Error("Browser action did not post " + url, { cause: error });
  });
  const payload = await response.json();
  assert.ok(response.ok(), url + " returned " + response.status() + ": " + JSON.stringify(payload));
  return payload;
}

async function confirmPosting(page, buttonName, url, reviewedDescription) {
  await clickButton(page, buttonName);
  await page.waitForSelector('[data-testid="dialog-confirm-action"]', { visible: true });
  if (reviewedDescription) {
    const dialog = await page.$eval('[data-testid="dialog-confirm-action"]', (element) => element.textContent);
    assert.ok(dialog.includes(reviewedDescription), "Unexpected confirmation: " + dialog);
  }
  return postFromUi(page, url, () =>
    page.locator('[data-testid="dialog-confirm-action"] [data-testid="button-confirm-confirm"]').click()
  );
}

export async function runRetailSackOperator(page, fixture, queryOne, outputDir) {
  const posts = [];
  const onRequest = (request) => {
    const url = new URL(request.url()).pathname;
    if (request.method() === "POST" && (url.startsWith(intakePath) || url === "/api/retail/sack-offload"))
      posts.push({ url, body: JSON.parse(request.postData()) });
  };
  page.on("request", onRequest);
  try {
    const evidence = await exerciseSack(page, fixture, queryOne, outputDir);
    const receipt = intakePath + "/" + evidence.receiptId;
    assert.deepEqual(
      posts.map((p) => p.url),
      [
        intakePath,
        receipt + "/confirm",
        receipt + "/contents",
        receipt + "/contents",
        receipt + "/submit",
        "/api/retail/sack-offload",
        "/api/retail/sack-offload",
      ]
    );
    assert.deepEqual(
      posts.slice(2, 4).map((p) => p.body.lines.map((line) => [line.name, line.quantity, line.sellingPrice])),
      [[["Browser shirt", 150, 5]], [["Browser trousers", 50, 5]]]
    );
    return { ...evidence, postingRequests: posts.length };
  } finally {
    page.off("request", onRequest);
  }
}
async function exerciseSack(page, fixture, queryOne, outputDir) {
  const { supplierId, receivingId, shopId } = fixture.retail;
  const companyId = fixture.companies.retail;
  async function checkBalances(receiving, shop, payable) {
    const result = await queryOne(
      `SELECT
        (SELECT COALESCE(sum(quantity),0)::int FROM retail_variant_inventory WHERE company_id=$1 AND location_id=$2) AS receiving,
        (SELECT COALESCE(sum(quantity),0)::int FROM retail_variant_inventory WHERE company_id=$1 AND location_id=$3) AS shop,
        (SELECT COALESCE(sum(e.credit_amount-e.debit_amount),0)::text FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
          WHERE v.company_id=$1 AND e.supplier_id=$4 AND v.deleted_at IS NULL AND NOT v.optional) AS payable`,
      [companyId, receivingId, shopId, supplierId]
    );
    assert.deepEqual([result.receiving, result.shop, Number(result.payable)], [receiving, shop, payable]);
  }

  // Seed the external draft through the API. The operator reopens it in Saved sacks.
  const draft = await postFromUi(page, intakePath, () =>
    page.evaluate(
      async ({ url, supplierId, receivingId }) => {
        const response = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            sourceType: "external",
            idempotencyKey: "sack-intake-" + crypto.randomUUID(),
            supplierId,
            locationId: receivingId,
            sackReference: "P7-SACK-200",
            baleType: "Browser mixed sack",
            invoiceReference: "P7-SACK-INVOICE",
            // Only a purchase dated today (UTC here) may open an unused Retail company by itself.
            invoiceDate: new Date().toISOString().slice(0, 10),
            currency: "USD",
            exchangeRate: "1",
            totalCost: "200",
          }),
        });
        // Until the body is read the browser may not finish the response, and response.json() waits for that.
        await response.text();
      },
      { url: intakePath, supplierId, receivingId }
    )
  );
  await clickButton(page, "Sack Management");
  await select(page, "Status", "draft");
  await clickButton(page, "P7-SACK-200");
  assert.equal(draft.status, "draft");
  await checkBalances(0, 0, 0);

  const receipt = intakePath + "/" + draft.operationId;
  const pending = await confirmPosting(page, "Confirm pending receipt", receipt + "/confirm");
  assert.equal(pending.status, "pending");
  await checkBalances(0, 0, 200);

  await fill(page, "Item name", "Browser shirt");
  await fill(page, "Category", "Clothing");
  await fill(page, "Quantity", "150");
  await fill(page, "Selling price (USD)", "5");
  await postFromUi(page, receipt + "/contents", () => clickButton(page, "Add item"));

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Supplier Stock");
  sheet.addRow(["Item Name", "Category", "Quantity", "Selling Price"]);
  sheet.addRow(["Browser trousers", "Clothing", 50, 5]);
  const workbookPath = path.join(outputDir, "sack-items.xlsx");
  await workbook.xlsx.writeFile(workbookPath);
  const upload = await page.waitForSelector('input[type="file"][accept=".xlsx,.csv"]');
  await upload.uploadFile(workbookPath);
  await postFromUi(page, receipt + "/contents", () => clickButton(page, "Append 1 rows"));
  const saved = await queryOne(
    "SELECT metadata->'contents' AS lines FROM retail_stock_operations WHERE id=$1 AND company_id=$2",
    [draft.operationId, companyId]
  );
  assert.deepEqual(
    saved.lines.map((line) => [line.name, line.quantity, line.sellingPrice]),
    [
      ["Browser shirt", 150, 5],
      ["Browser trousers", 50, 5],
    ]
  );
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[role="dialog"] p')].some((el) => el.textContent.endsWith("Items: 200"))
  );
  await clickButton(page, "Review saved allocation");
  const submitted = await confirmPosting(page, "Submit sack", receipt + "/submit");
  assert.equal(submitted.status, "submitted");
  await checkBalances(200, 0, 200);

  async function offload(expected, partial) {
    await clickButton(page, "Offload / movement history");
    await select(page, "Main destination", shopId);
    if (partial) {
      await clickButton(page, "Partial");
      const selector = 'input[aria-label="Move quantity for Browser shirt"]';
      const field = await page.waitForSelector(selector, { visible: true });
      await page.waitForFunction((el) => el.isConnected && !el.disabled, {}, field);
      await field.click();
      await page.keyboard.type(String(expected));
      assert.equal(await field.evaluate((el) => el.value), String(expected), "Reviewed partial quantity");
    }
    const destination = await page.$eval('::-p-aria([name="Main destination"][role="combobox"])', (el) => ({
      id: Number(el.value),
      name: el.selectedOptions[0].textContent.trim(),
    }));
    assert.equal(destination.id, shopId);
    const movement = await confirmPosting(
      page,
      "Offload " + expected + " pieces",
      "/api/retail/sack-offload",
      "Move " + expected + " pieces to " + destination.name + "."
    );
    assert.equal(movement.toLocationId, shopId);
    assert.ok(movement.sacks.every((event) => event.toLocationId === shopId));
    assert.equal(movement.movedQuantity, expected);
    assert.equal(Number(movement.movedValue), expected);
    await clickButton(page, "Done");
  }
  await offload(80, true);
  await checkBalances(120, 80, 200);
  await offload(120, false);
  await checkBalances(0, 200, 200);
  return { receiptId: draft.operationId, supplierPayable: 200, shopPieces: 200, offloads: [80, 120] };
}
