import { createCheckout } from "./catalog-checkout.mjs?v=5";
import { openPhoto } from "./catalog-photo.mjs?v=1";

const find = id => document.getElementById(id);
const key = location.hash.slice(1);
const pageSize = 50;
const filters = ["category", "size", "color"];
const cards = new Map();
let products = [];
let page = 1;
let loading = false;
let lastRefresh = 0;

function request(suffix, signal, image = false) {
  return fetch("/shared-stock/data" + suffix, {
    headers: { "X-Catalog-Key": key },
    credentials: "omit",
    cache: image ? "default" : "no-store",
    signal,
  });
}

function element(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function photoQuery(item, detail = false) {
  const params = new URLSearchParams({ photo: String(item.variant) });
  if (item.photoVersion) params.set("v", item.photoVersion);
  if (detail) params.set("view", "detail");
  return "?" + params;
}

async function showPhoto(record) {
  const { figure, controller, item } = record;
  const { signal } = controller;
  try {
    const response = await request(photoQuery(item), signal, true);
    if (!response.ok) return;
    const blob = await response.blob();
    if (signal.aborted) return;
    const image = new Image();
    image.alt = "";
    const url = URL.createObjectURL(blob);
    try {
      image.src = url;
      await image.decode();
      if (signal.aborted) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "photo-open";
      button.setAttribute("aria-label", "Enlarge " + figure.dataset.label);
      button.onclick = () => openPhoto(blob, figure.dataset.label, cancel =>
        request(photoQuery(item, true), cancel, true));
      button.append(image);
      figure.replaceChildren(button);
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    // Keep the initials if a photo is unavailable.
  }
}

const observer = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting || !target.isConnected) continue;
    observer.unobserve(target);
    const record = cards.get(Number(target.dataset.variant));
    if (record?.figure === target) void showPhoto(record);
  }
});

function signature(item) {
  return JSON.stringify([item.name, item.category, item.color, item.size, item.hasPhoto, item.photoVersion]);
}

function card(item) {
  const article = document.createElement("article");
  const figure = element("figure", item.name.slice(0, 2).toUpperCase());
  figure.dataset.variant = item.variant;
  figure.dataset.label = [item.name, item.color, item.size].filter(Boolean).join(" · ");
  const details = document.createElement("div");
  const stock = element("strong", "");
  const variant = [item.color === "Default" ? "" : item.color, item.size].filter(Boolean).join(" · ");
  details.append(element("p", item.category || ""), element("h2", item.name), element("p", variant), stock);
  const add = element("button", "");
  add.type = "button";
  add.className = "add-cart";
  add.setAttribute("aria-label", "Add " + item.name + " " + item.color + " " + item.size + " to cart");
  add.dataset.cartVariant = String(item.variant);
  const record = { article, figure, stock, add, details, item, signature: signature(item), controller: new AbortController() };
  add.onclick = () => checkout.add(record.item);
  article.append(figure, details);
  if (item.hasPhoto) observer.observe(figure);
  return record;
}

function updateCard(record, item) {
  record.item = item;
  const quantity = checkout.quantity(item.variant);
  const available = Number.isSafeInteger(item.availableQuantity) ? item.availableQuantity : null;
  const stockLabel = available === null ? "In stock" : available + " available";
  if (record.stock.textContent !== stockLabel) record.stock.textContent = stockLabel;
  if (checkout.isEnabled()) {
    if (!record.add.isConnected) record.details.append(record.add);
    const label = available !== null && quantity >= available ? "All available in cart"
      : quantity ? "Add another (" + quantity + ")" : "Add to cart";
    if (record.add.textContent !== label) record.add.textContent = label;
    record.add.disabled = !checkout.canAdd(item);
  } else {
    record.add.remove();
  }
}

function removeCard(id, record) {
  record.controller.abort();
  observer.unobserve(record.figure);
  record.article.remove();
  cards.delete(id);
}

function syncFilters() {
  for (const field of filters) {
    const select = find(field);
    const chosen = select.value;
    const values = [...new Set(products.filter(item => item.available).map(item => item[field]).filter(Boolean))];
    if (chosen && !values.includes(chosen)) values.push(chosen);
    values.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    if (JSON.stringify([...select.options].slice(1).map(option => option.value)) === JSON.stringify(values)) continue;
    const first = select.options[0];
    select.replaceChildren(first, ...values.map(value => new Option(value, value)));
    select.value = chosen;
  }
}

function render() {
  const query = find("search").value.toLowerCase().trim();
  const matches = products.filter(item => item.available &&
    filters.every(field => !find(field).value || item[field] === find(field).value) &&
    [item.name, item.category, item.color, item.size].join(" ").toLowerCase().includes(query));
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  page = Math.min(page, pages);
  const countLabel = matches.length ? matches.length + " options" : "No matching products";
  if (find("count").textContent !== countLabel) find("count").textContent = countLabel;
  const visible = matches.slice((page - 1) * pageSize, page * pageSize);
  const wanted = new Set(visible.map(item => item.variant));
  for (const [id, record] of cards) {
    if (!wanted.has(id)) removeCard(id, record);
  }
  const grid = find("grid");
  visible.forEach((item, index) => {
    let record = cards.get(item.variant);
    if (record && record.signature !== signature(item)) {
      removeCard(item.variant, record);
      record = undefined;
    }
    if (!record) {
      record = card(item);
      cards.set(item.variant, record);
    }
    // Do not detach existing images or buttons for stock-only changes.
    if (grid.children[index] !== record.article) grid.insertBefore(record.article, grid.children[index] ?? null);
    updateCard(record, item);
  });
  find("page").textContent = page + " / " + pages;
  find("prev").disabled = page === 1;
  find("next").disabled = page === pages;
}

async function refresh() {
  if (loading || document.hidden) return;
  loading = true;
  lastRefresh = Date.now();
  try {
    const response = await request("", AbortSignal.timeout(20000));
    if (response.status === 403) {
      clearInterval(timer);
      find("viewer").close();
      products = [];
      checkout.update(products, false);
      syncFilters();
      render();
      find("status").textContent = "Invalid or expired link. Ask for a new catalog link.";
      return;
    }
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error();
    products = data;
    checkout.update(products, response.headers.get("X-Catalog-Ordering") === "enabled");
    syncFilters();
    render();
    find("status").textContent = "Stock updates automatically";
  } catch {
    find("status").textContent = "Availability may be outdated. Retrying automatically.";
  } finally {
    loading = false;
  }
}

const checkout = createCheckout({ key, refresh, renderCatalog: render });

find("search").oninput = () => { page = 1; render(); };
for (const field of filters) {
  find(field).onchange = () => { page = 1; render(); };
}
for (const id of ["prev", "next"]) {
  find(id).onclick = () => {
    page += id === "prev" ? -1 : 1;
    render();
    window.scrollTo(0, 0);
  };
}
window.addEventListener("hashchange", () => location.reload());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && Date.now() - lastRefresh >= 60000) void refresh();
});
const timer = setInterval(refresh, 60000);
refresh();
