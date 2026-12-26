/** Real detail-route fixtures in the selected disposable Phase 9 company.
 * All postings go through application APIs; no arbitrary IDs or synthetic responses.
 */
export async function resolveDesktopSeeds(page, options) {
  return page.evaluate(async ({ workspace, companyId, companyCode, createMissing }) => {
    if (createMissing && (!["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) ||
      !["PHASE9-ERP", "PHASE9-PROPERTIES", "PHASE9-RETAIL"].includes(companyCode))) {
      throw new Error("Desktop fixture writes require the local Phase 9 company");
    }
    const diagnostics = [];
    const ids = {};
    const date = new Date().toISOString().slice(0, 10);
    ids.year = Number(date.slice(0, 4));
    ids.month = Number(date.slice(5, 7));
    const call = async (url, body) => {
      const method = body === undefined ? "GET" : "POST";
      try {
        if (body !== undefined && !createMissing) return undefined;
        const headers = {};
        if (body !== undefined) {
          headers["content-type"] = "application/json";
          const identity = await crypto.subtle.digest("SHA-256",
            new TextEncoder().encode(JSON.stringify([companyId, url, body])));
          headers["x-idempotency-key"] = body.clientRequestId ?? Array.from(new Uint8Array(identity),
            (byte) => byte.toString(16).padStart(2, "0")).join("");
          const token = await fetch("/api/csrf-token", { credentials: "include", cache: "no-store" });
          if (token.ok) headers["x-csrf-token"] = (await token.json()).csrfToken;
        }
        const response = await fetch(url, { method, credentials: "include", cache: "no-store", headers,
          body: body === undefined ? undefined : JSON.stringify(body) });
        if (response.ok) return response.json();
        diagnostics.push({ method, url, status: response.status, detail: await response.json().catch(() => null) });
      } catch (error) {
        diagnostics.push({ method, url, error: String(error) });
      }
    };
    const rows = (value) => {
      if (Array.isArray(value)) return value;
      for (const key of ["items", "data", "rows", "products", "containers", "vouchers", "purchaseOrders", "offloads"]) {
        if (Array.isArray(value?.[key])) return value[key];
      }
    };
    const find = async (url, predicate = () => true, payload) => {
      const list = rows(await call(url));
      if (!list) return undefined; // A failed/unrecognized list is not an empty list.
      return list.find(predicate) ?? (payload && createMissing ? await call(url, payload) : undefined);
    };
    const id = (record) => Number.isSafeInteger(Number(record?.id)) && Number(record.id) > 0
      ? Number(record.id) : undefined;
    const prefix = companyCode;
    if (workspace === "retail-admin") {
      ids.product = id(await find("/api/retail/products", (r) => r.code === "DESKTOP-AUDIT", {
        code: "DESKTOP-AUDIT", name: "Desktop audit shirt", brandName: "Fixture Clothing",
        variants: [{ size: "M", color: "Blue", cost: 10, sellingPrice: 20 }],
      }));
      return { ids, diagnostics };
    }
    const isPos = workspace === "pos";
    const locationCode = prefix + "-MAIN";
    const locationRow = await find("/api/locations", (r) => r.code === locationCode);
    ids.location = id(locationRow);
    const group = await find("/api/stock-groups", (r) => r.code === "DESKTOP-AUDIT",
      isPos ? undefined : { code: "DESKTOP-AUDIT", name: "Desktop audit stock" });
    ids.group = id(group);
    ids.stockItem = id(await find("/api/stock-items", (r) => r.code === "DESKTOP-AUDIT",
      !isPos && ids.group ? { code: "DESKTOP-AUDIT", name: "Desktop audit item", uom: "PCS",
        stockGroupId: ids.group, sellingPrice: "9.00" } : undefined));
    const cash = await find("/api/ledger-accounts", (r) => r.name === "Desktop Audit Cash" && r.accountType === "Cash",
      isPos ? undefined : { companyId, name: "Desktop Audit Cash", accountType: "Cash", subType: "Cash" });
    ids.account = id(cash);
    if (!isPos) {
      const supplier = await find("/api/suppliers", (r) => r.code === "DESKTOP-AUDIT",
        { code: "DESKTOP-AUDIT", legalName: "Desktop audit supplier" });
      ids.supplier = id(supplier);
      // The imported PO is funded by normal purchase posting and offloaded through
      // the real lifecycle. A separate tracked container stays OTW for POS.
      const containerNumber = prefix + "-PO";
      const containers = rows(await call("/api/containers"));
      let container = containers?.find((r) => r.containerNumber === containerNumber);
      if (!container && containers && ids.supplier && ids.stockItem && createMissing) {
        const imported = await call("/api/po-import/import", {
          fileHash: prefix + "-desktop-po", fileName: "desktop-audit-po.xlsx", containerNumber,
          supplierId: ids.supplier, importDate: date, freightPaidBy: "supplier",
          preview: [{ containerNumber, itemsTotal: 140, chargesTotal: 0, grandTotal: 140, itemsCount: 1,
            charges: { freight: 0, surcharge: 0, fumigation: 0, documentCharges: 0, discount: 0, otherCharges: 0 },
            items: [{ poNumber: prefix + "-PO-1", stockItemId: ids.stockItem, barcode: "DESKTOP-AUDIT",
              itemName: "Desktop audit item", quantity: 20, rate: 7, lineTotal: 140, currency: "USD" }] }],
        });
        if (imported?.containerId) container = await call("/api/containers/" + imported.containerId);
      }
      ids.container = id(container) ?? id(container?.container);
      if (ids.container) {
        const purchaseOrders = rows(await call("/api/containers/" + ids.container + "/purchase-orders"));
        ids.purchaseOrder = id(purchaseOrders?.find((r) => r.poNumber === prefix + "-PO-1"));
        let offload = (rows(await call("/api/offloads")) || []).find((r) => r.containerId === ids.container);
        if (!offload && ids.location && ids.purchaseOrder && createMissing) {
          await call("/api/containers/" + ids.container + "/offload", {
            locationId: ids.location, offloadDate: date, duties: "0", officeCharges: "0",
            transferCharges: "0", transportFees: "0",
          });
          offload = (rows(await call("/api/offloads")) || []).find((r) => r.containerId === ids.container);
        }
        ids.offload = id(offload);
      }
      if (workspace === "erp" && ids.supplier && locationRow) {
        await find("/api/containers", (r) => r.containerNumber === prefix + "-OTW", {
          containerNumber: prefix + "-OTW", supplierId: ids.supplier, status: "OTW",
          importDate: date, shopName: locationRow.name,
        });
      }
      const expense = await find("/api/ledger-accounts", (r) => r.name === "Desktop Audit Expense",
        { companyId, name: "Desktop Audit Expense", accountType: "Expense", subType: "Indirect Expense" });
      let voucher = await find("/api/vouchers", (r) => r.voucherType === "Journal" && r.description === "Desktop audit journal");
      if (!voucher && ids.account && id(expense) && createMissing) {
        const response = await call("/api/vouchers/journal", {
          clientRequestId: prefix + "-desktop-journal", notes: "Desktop audit journal", voucherDate: date,
          entries: [
            { type: "DR", accountType: "ledger", accountId: id(expense), accountName: expense.name, amount: "10.00" },
            { type: "CR", accountType: "ledger", accountId: ids.account, accountName: cash.name, amount: "10.00" },
          ],
        });
        voucher = response?.voucher ?? response;
      }
      ids.voucher = id(voucher);
    } else {
      ids.container = id(await find("/api/pos/containers-otw", (r) => r.containerNumber === prefix + "-OTW"));
    }
    if (workspace === "erp" || isPos) {
      const saleKey = prefix + (isPos ? "-pos-sale" : "-dev-sale");
      let sale = await find("/api/vouchers", (r) => r.voucherType === "Sales" && r.clientSaleId === saleKey);
      if (!sale && ids.location && ids.stockItem && ids.account && createMissing) {
        sale = (await call("/api/pos/sales", { locationId: ids.location, voucherDate: date,
          paymentAccountType: "ledger", paymentAccountId: ids.account, clientSaleId: saleKey,
          items: [{ stockItemId: ids.stockItem, quantity: 1, rate: 9 }] }))?.voucher;
      }
      ids.sale = id(sale);
    }
    return { ids, diagnostics };
  }, options);
}

/**
 * The owner-intelligence pages exist only while their switches are ON, and a new company starts with
 * all of them OFF. Turns them on in the disposable company through the real settings API, so the audit
 * opens the pages themselves instead of the landing page the access guard sends a blocked route to.
 */
export async function enableOwnerIntelligence(page, companyCode) {
  await page.evaluate(async (code) => {
    if (!["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) || code !== "PHASE9-FACTORY") {
      throw new Error("Owner intelligence fixture writes require the local Phase 9 Factory company");
    }
    const url = "/api/factory/intelligence-suite/settings";
    const read = async (response) => {
      if (!response.ok) throw new Error("Owner intelligence settings: HTTP " + response.status + " " + (await response.text()));
      return response.json();
    };
    const { switches, config, revision } = await read(await fetch(url, { credentials: "include", cache: "no-store" }));
    if (Object.values(switches).every(Boolean)) return;
    const headers = { "content-type": "application/json" };
    const token = await fetch("/api/csrf-token", { credentials: "include", cache: "no-store" });
    if (token.ok) headers["x-csrf-token"] = (await token.json()).csrfToken;
    const body = JSON.stringify({ expectedRevision: revision, action: "enable_all", config,
      switches: Object.fromEntries(Object.keys(switches).map((key) => [key, true])) });
    await read(await fetch(url, { method: "PUT", credentials: "include", headers, body }));
  }, companyCode);
}

/** Explicit bindings: a detail pattern must have the corresponding real record. */
export function desktopSeededRoutes(workspace, patterns, ids) {
  const routes = [];
  const erpKeys = {
    "/pos/edit/:id": ["sale"], "/pos-containers/:id": ["container"],
    "/ledger-monthly/:accountId": ["account"], "/ledger-vouchers/:accountId/:year/:month": ["account", "year", "month"],
    "/voucher-detail/:voucherId": ["voucher"], "/stock-query/:id": ["stockItem"],
    "/containers/:containerId/verification": ["container"], "/containers/:id": ["container"],
    "/offloads/:id": ["offload"], "/suppliers/:supplierId/proformas": ["supplier"], "/suppliers/:id/edit": ["supplier"],
    "/vouchers/:id/edit": ["voucher"], "/purchase-orders/:id/edit": ["purchaseOrder"],
    "/stock-items/:id/history": ["stockItem"], "/stock-items/:id/history/:year/:month": ["stockItem", "year", "month"],
    "/stock-items/:stockItemId/monthly-summary": ["stockItem"],
    "/locations/:locationId/stock-items/:stockItemId/history": ["location", "stockItem"],
    "/locations/:locationId/stock-items/:stockItemId/vouchers/:year/:month": ["location", "stockItem", "year", "month"],
    "/opening-stock/:groupId": ["group"], "/closing-stock/:groupId": ["group"],
    "/retail/products/:id": ["product"],
  };
  for (const pattern of patterns) {
    const keys = erpKeys[workspace === "properties" ? pattern.replace(/^\/properties/, "") : pattern];
    if (!keys || !keys.every((key) => Number.isSafeInteger(ids[key]) && ids[key] > 0)) continue;
    let index = 0;
    routes.push(pattern.replace(/:\w+/g, () => String(ids[keys[index++]])));
  }
  return routes;
}
