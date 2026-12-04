import assert from "node:assert/strict";
import path from "node:path";
import ExcelJS from "exceljs";

const intakePath = "/api/retail/sack-intake";

async function clickButton(page, name) {
  const button = await page.waitForSelector("::-p-aria([name=" + JSON.stringify(name) + '][role="button"])', {
    visible: true,
  });
  await page.waitForFunction((el) => el.isConnected && !el.disabled, {}, button);
  await button.press("Enter");
}

async function fill(page, name, value) {
  await page.locator("::-p-aria([name=" + JSON.stringify(name) + '][role="textbox"])').fill(value);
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

  await clickButton(page, "Sack Management");
  await clickButton(page, "External supplier");
  await select(page, "Supplier", supplierId);
  await select(page, "Receiving location", receivingId);
  await fill(page, "Sack reference", "P7-SACK-200");
  await fill(page, "Supplier invoice reference", "P7-SACK-INVOICE");
  await fill(page, "Total sack cost (USD)", "200");
  const draft = await postFromUi(page, intakePath, () => clickButton(page, "Save intake draft"));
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
