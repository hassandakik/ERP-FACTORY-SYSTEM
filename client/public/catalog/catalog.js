import { createCheckout } from "./catalog-checkout.mjs?v=4";

import { openPhoto } from "./catalog-photo.mjs?v=1";

const find = id => document.getElementById(id);
const key = location.hash.slice(1);
const pageSize = 50;
let products = [];
let page = 1;
let loading = false;
let photos = new AbortController();

function request(suffix, signal) {
  return fetch("/shared-stock/data" + suffix, {
    headers: { "X-Catalog-Key": key },
    credentials: "omit",
    cache: "no-store",
    signal,
  });
}

function element(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

async function showPhoto(figure, variant, signal) {
  try {
    const response = await request("?photo=" + variant, signal);
    if (!response.ok) return;
    const blob = await response.blob();
    if (signal.aborted) return;
    const image = new Image();
    image.alt = "";
    image.onload = () => {
      URL.revokeObjectURL(image.src);
      if (signal.aborted) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "photo-open";
      button.setAttribute("aria-label", "Enlarge " + figure.dataset.label);
      button.onclick = () => openPhoto(blob, figure.dataset.label, cancel =>
        request("?photo=" + variant + "&view=detail", cancel));
      button.append(image);
      figure.replaceChildren(button);
    };
    image.onerror = () => URL.revokeObjectURL(image.src);
    image.src = URL.createObjectURL(blob);
  } catch {
    // The initials remain visible if a photo is unavailable.
  }
}

function card(item) {
  const article = document.createElement("article");
  const figure = element("figure", item.name.slice(0, 2).toUpperCase());
  if (item.hasPhoto) {
    figure.dataset.variant = item.variant;
    figure.dataset.label = [item.name, item.color, item.size].filter(Boolean).join(" · ");
    observer.observe(figure);
  }
  const details = document.createElement("div");
  const stock = element("strong", "In stock");
  const variant = [item.color === "Default" ? "" : item.color, item.size].filter(Boolean).join(" · ");
  details.append(element("p", item.category || ""), element("h2", item.name), element("p", variant), stock);
  if (checkout.isEnabled()) {
    const add = element("button", checkout.quantity(item.variant) ? "Add another (" + checkout.quantity(item.variant) + ")" : "Add to cart");
    add.type = "button";
    add.className = "add-cart";
    add.disabled = !checkout.canAdd(item);
    add.setAttribute("aria-label", "Add " + item.name + " " + item.color + " " + item.size + " to cart");
    add.dataset.cartVariant = String(item.variant);
    add.onclick = () => {
      checkout.add(item);
      find("grid").querySelector('[data-cart-variant="' + item.variant + '"]')?.focus();
    };
    details.append(add);
  }
  article.append(figure, details);
  return article;
}

const observer = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting || !target.isConnected) continue;
    observer.unobserve(target);
    showPhoto(target, target.dataset.variant, photos.signal);
  }
});

function render() {
  photos.abort();
  photos = new AbortController();
  observer.disconnect();
  const query = find("search").value.toLowerCase().trim();
  const matches = products.filter(item => item.available &&
    [item.name, item.category, item.color, item.size].join(" ").toLowerCase().includes(query));
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  page = Math.min(page, pages);
  find("count").textContent = matches.length ? matches.length + " options" : "No matching products";
  find("grid").replaceChildren(...matches.slice((page - 1) * pageSize, page * pageSize).map(card));
  find("page").textContent = page + " / " + pages;
  find("prev").disabled = page === 1;
  find("next").disabled = page === pages;
}

async function refresh() {
  if (loading || document.hidden) return;
  loading = true;
  try {
    const response = await request("", AbortSignal.timeout(20000));
    if (response.status === 403) {
      clearInterval(timer);
      find("viewer").close();
      products = [];
      checkout.update(products, false);
      render();
      find("status").textContent = "Invalid or expired link. Ask for a new catalog link.";
      return;
    }
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error();
    products = data;
    checkout.update(products, response.headers.get("X-Catalog-Ordering") === "enabled");
    render();
    find("status").textContent = "Updated " + new Date().toLocaleTimeString() + " · Refreshes every minute";
  } catch {
    find("status").textContent = "Unable to refresh. Availability may be outdated. Retrying in one minute.";
  } finally {
    loading = false;
  }
}

const checkout = createCheckout({ key, refresh, renderCatalog: render });

find("search").oninput = () => { page = 1; render(); };
for (const id of ["prev", "next"]) {
  find(id).onclick = () => {
    page += id === "prev" ? -1 : 1;
    render();
    window.scrollTo(0, 0);
  };
}
window.addEventListener("hashchange", () => location.reload());
document.addEventListener("visibilitychange", refresh);
const timer = setInterval(refresh, 60000);
refresh();
