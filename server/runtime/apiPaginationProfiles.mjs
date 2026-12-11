// Extracted from ./apiPagination.mjs

function compactOtwContainerSummary(body) {
  return body
    .filter((container) => container?.status === "OTW")
    .map((container) => ({
      id: container.id,
      status: container.status,
      grandTotal: container.grandTotal,
    }));
}

// Numeric OTW amount, with missing or non-finite values counted as zero.
function finiteOtwAmount(value) {
  const amount = Number(value || 0);
  return Number.isFinite(amount) ? amount : 0;
}

function stockOtwGroupKey(row) {
  return JSON.stringify([
    row?.stockItemName || "",
    row?.containerNumber || "",
    row?.supplierName || "",
    row?.gradeName || "",
    row?.categoryName || "",
  ]);
}

function newStockOtwGroup(row, quantity, totalCost) {
  return {
    stockItemName: row?.stockItemName || "",
    containerNumber: row?.containerNumber || "",
    supplierName: row?.supplierName || "Unknown",
    gradeName: row?.gradeName ?? null,
    categoryName: row?.categoryName ?? null,
    quantity,
    totalCost,
  };
}

function compactStockOtwItems(body) {
  const grouped = new Map();

  for (const row of body) {
    const key = stockOtwGroupKey(row);
    const quantity = finiteOtwAmount(row?.quantity);
    const totalCost = finiteOtwAmount(row?.totalCost);
    const existing = grouped.get(key);

    if (existing) {
      existing.quantity += quantity;
      existing.totalCost += totalCost;
      continue;
    }

    grouped.set(key, newStockOtwGroup(row, quantity, totalCost));
  }

  return [...grouped.values()].map((row) => ({
    stockItemName: row.stockItemName,
    quantity: String(row.quantity),
    totalCost: String(row.totalCost),
    rate: String(row.quantity === 0 ? 0 : row.totalCost / row.quantity),
    containerNumber: row.containerNumber,
    supplierName: row.supplierName,
    gradeName: row.gradeName,
    categoryName: row.categoryName,
  }));
}

// Index of the row's [containerNumber, supplierName] pair in the v2
// container table, appending the pair the first time it is seen.
function otwContainerIndex(containers, containerIndexes, row) {
  const containerNumber = row?.containerNumber || "";
  const supplierName = row?.supplierName || "Unknown";
  const containerKey = JSON.stringify([containerNumber, supplierName]);
  let containerIndex = containerIndexes.get(containerKey);
  if (containerIndex === undefined) {
    containerIndex = containers.length;
    containerIndexes.set(containerKey, containerIndex);
    containers.push([containerNumber, supplierName]);
  }
  return containerIndex;
}

// Finds or creates the v2 entry for the row's stock item, filling in a grade
// or category that earlier rows left empty.
function otwItemEntry(items, row) {
  const itemName = row?.stockItemName || "";
  let item = items.get(itemName);
  if (!item) {
    item = {
      n: itemName,
      g: row?.gradeName ?? null,
      c: row?.categoryName ?? null,
      r: new Map(),
    };
    items.set(itemName, item);
  } else {
    if (!item.g && row?.gradeName) item.g = row.gradeName;
    if (!item.c && row?.categoryName) item.c = row.categoryName;
  }
  return item;
}

function addOtwContainerAmounts(item, containerIndex, row) {
  const quantity = finiteOtwAmount(row?.quantity);
  const totalCost = finiteOtwAmount(row?.totalCost);
  const existing = item.r.get(containerIndex);
  if (existing) {
    existing[1] += quantity;
    existing[2] += totalCost;
  } else {
    item.r.set(containerIndex, [containerIndex, quantity, totalCost]);
  }
}

function compactStockOtwItemsV2(body) {
  const containers = [];
  const containerIndexes = new Map();
  const items = new Map();

  for (const row of body) {
    const containerIndex = otwContainerIndex(containers, containerIndexes, row);
    const item = otwItemEntry(items, row);
    addOtwContainerAmounts(item, containerIndex, row);
  }

  return {
    c: containers,
    i: [...items.values()]
      .sort((left, right) => left.n.localeCompare(right.n))
      .map((item) => ({
        n: item.n,
        g: item.g,
        c: item.c,
        r: [...item.r.values()].sort((left, right) => left[0] - right[0]),
      })),
  };
}

function compactCombinedContainerDetail(body) {
  const pos = Array.isArray(body?.pos)
    ? body.pos.map((po) => ({
        items: Array.isArray(po?.items)
          ? po.items.map((item) => ({
              stockItemId: item?.stockItemId ?? null,
              stockItemName: item?.stockItemName || item?.itemName || "",
              itemName: item?.itemName || item?.stockItemName || "",
              stockGroupId: item?.stockGroupId ?? null,
              stockGroupName: item?.stockGroupName || "",
              quantity: item?.quantity || "0",
              rate: item?.rate || "0",
            }))
          : [],
      }))
    : [];

  return { pos };
}

function compactWorkerBaleSummary(body) {
  return body.map((bale) => ({
    id: bale?.id,
    baleCode: bale?.baleCode,
    productName: bale?.productName ?? null,
    weightKg: bale?.weightKg,
    totalCost: bale?.totalCost,
    status: bale?.status,
    finalizedAt: bale?.finalizedAt ?? null,
  }));
}

function compactLedgerPicker(body) {
  return body.map((account) => ({
    id: account?.id,
    code: account?.code,
    name: account?.name,
    accountType: account?.accountType,
    subType: account?.subType ?? null,
    parentId: account?.parentId ?? null,
    active: account?.active !== false,
    isHidden: account?.isHidden === true,
  }));
}

function compactLocationInventoryView(body) {
  return body.map((item) => ({
    inventoryId: item?.inventoryId ?? null,
    locationId: item?.locationId,
    stockItemId: item?.stockItemId,
    quantity: item?.quantity,
    averageRate: item?.averageRate,
    totalValue: item?.totalValue,
    stockItemCode: item?.stockItemCode ?? "",
    stockItemName: item?.stockItemName ?? "",
    stockItemUom: item?.stockItemUom ?? "",
    stockGroupId: item?.stockGroupId ?? null,
    stockGroupName: item?.stockGroupName ?? null,
    stockGroupCode: item?.stockGroupCode ?? null,
    stockItemActive: item?.stockItemActive ?? null,
    categoryId: item?.categoryId ?? null,
    categoryName: item?.categoryName ?? null,
  }));
}

function compactAnalyticsAccounts(body) {
  if (!body || typeof body !== "object" || !Array.isArray(body.accounts)) return body;

  const accounts = body.accounts
    .filter((account) => account?.type === "ledger" || account?.type === "bank" || account?.type === "fixedAsset")
    .map((account) => ({
      id: account?.id,
      accountId: account?.accountId,
      type: account?.type,
      code: account?.code ?? "",
      name: account?.name ?? "",
      accountType: account?.accountType ?? null,
      subType: account?.subType ?? null,
      balance: account?.balance ?? "0",
      balanceSide: account?.balanceSide ?? null,
      parentId: account?.parentId ?? null,
    }));

  return { accounts, asOfDate: body.asOfDate };
}

// Response profiles in match order: the first entry whose path, profile and
// body shape all match compacts the body.
const responseProfiles = [
  {
    matches: (pathname, profile, body) =>
      pathname === "/api/containers" && profile === "otw-summary" && Array.isArray(body),
    compact: compactOtwContainerSummary,
  },
  {
    matches: (pathname, profile, body) =>
      pathname === "/api/containers/otw-items" && profile === "stock-otw" && Array.isArray(body),
    compact: compactStockOtwItems,
  },
  {
    matches: (pathname, profile, body) =>
      pathname === "/api/containers/otw-items" && profile === "stock-otw-v2" && Array.isArray(body),
    compact: compactStockOtwItemsV2,
  },
  {
    matches: (pathname, profile, body) =>
      /^\/api\/containers\/\d+$/.test(pathname) && profile === "combined-detail" && body && typeof body === "object",
    compact: compactCombinedContainerDetail,
  },
  {
    matches: (pathname, profile, body) =>
      /^\/api\/factory\/workers\/\d+\/bales$/.test(pathname) &&
      profile === "worker-bales-summary" &&
      Array.isArray(body),
    compact: compactWorkerBaleSummary,
  },
  {
    matches: (pathname, profile, body) =>
      pathname === "/api/ledger-accounts" && profile === "picker" && Array.isArray(body),
    compact: compactLedgerPicker,
  },
  {
    matches: (pathname, profile, body) =>
      /^\/api\/locations\/\d+\/inventory$/.test(pathname) && profile === "view" && Array.isArray(body),
    compact: compactLocationInventoryView,
  },
  {
    matches: (pathname, profile) => pathname === "/api/accounts/all" && profile === "analytics",
    compact: compactAnalyticsAccounts,
  },
];

export function applyResponseProfile(pathname, searchParams, body) {
  const profile = searchParams.get("profile");
  if (!profile) return body;

  const match = responseProfiles.find((entry) => entry.matches(pathname, profile, body));
  return match ? match.compact(body) : body;
}
