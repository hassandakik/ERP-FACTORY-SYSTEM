import { buildOrder, changeQuantity, countItems, itemLabel, reconcileCart, retryPayload, availablePieces, MAX_PIECES } from "./catalog-cart.mjs?v=4";

export function createCheckout({ key, refresh, renderCatalog }) {
  const find = id => document.getElementById(id);
  const cart = new Map();
  const dialog = find("cart-dialog");
  const form = find("checkout");
  const submit = find("place-order");
  const status = find("checkout-status");
  const receipt = find("receipt");
  let enabled = false;
  let submitting = false;
  let pending = null;
  let completed = false;
  let challenge = null;
  let sendingCode = false;
  const codeButton = find("send-code");
  const codeStatus = find("phone-verification-status");

  function button(text, label, action, disabled = false) {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = text;
    node.setAttribute("aria-label", label);
    node.disabled = disabled;
    node.onclick = action;
    return node;
  }

  function updateAddress() {
    const delivery = form.elements.fulfillment.value === "delivery";
    find("address-label").hidden = !delivery;
    form.elements.address.required = delivery;
  }

  function rowElement({ item, quantity }) {
    const row = document.createElement("div");
    row.className = "cart-row";
    const title = document.createElement("span");
    const available = availablePieces(item);
    title.textContent = itemLabel(item) + " · " + available + " available" + (quantity > available ? " (reduce quantity)" : "");
    const controls = document.createElement("div");
    controls.className = "cart-controls";
    const count = document.createElement("span");
    count.textContent = String(quantity);
    const locked = submitting || sendingCode || !!pending;
    controls.append(
      button("−", "Remove one " + itemLabel(item), () => change(item, -1), locked),
      count,
      button("+", "Add one " + itemLabel(item), () => change(item, 1),
        locked || quantity >= available || countItems(cart) >= MAX_PIECES)
    );
    row.append(title, controls);
    return row;
  }

  function renderCart() {
    const total = countItems(cart);
    find("cart-open").hidden = !enabled && !pending;
    find("cart-open").textContent = "Cart (" + total + ")";
    find("cart-items").replaceChildren(...[...cart.values()].map(rowElement));
    find("cart-total").textContent = total ? total + " piece" + (total === 1 ? "" : "s") : "Your cart is empty.";
    form.hidden = completed || !total;
    const locked = submitting || sendingCode || !!pending;
    for (const field of form.elements) {
      if (field !== submit) field.disabled = locked;
    }
    const unavailable = [...cart.values()].some(row => row.quantity > availablePieces(row.item));
    codeButton.disabled = locked || !enabled;
    submit.disabled = submitting || sendingCode || !enabled || !total || (!pending && (unavailable || !challenge));
    submit.textContent = submitting ? "Submitting…" : pending ? "Retry order" : "Place order";
    if (!submitting && !pending && unavailable && !completed) {
      status.textContent = "Stock has changed. Reduce selected quantities to the available amount.";
    } else if (!unavailable && status.textContent === "Stock has changed. Reduce selected quantities to the available amount.") {
      status.textContent = "";
    }
  }

  function change(item, delta) {
    if (!enabled || submitting || sendingCode || pending) return;
    if (completed) {
      completed = false;
      receipt.hidden = true;
      receipt.replaceChildren();
      status.textContent = "";
    }
    if (!changeQuantity(cart, item, delta)) return;
    status.textContent = "";
    renderCart();
    renderCatalog();
  }

  function update(products, orderingEnabled) {
    const previous = JSON.stringify([...cart.values()]);
    const changed = enabled !== orderingEnabled;
    enabled = orderingEnabled;
    reconcileCart(cart, products);
    if (changed || previous !== JSON.stringify([...cart.values()])) renderCart();
  }

  function finish(data) {
    pending = null;
    challenge = null;
    codeStatus.textContent = "";
    cart.clear();
    form.reset();
    updateAddress();
    completed = true;
    receipt.hidden = false;
    const heading = document.createElement("h2");
    heading.textContent = data.status === "pending" ? "Order received" : "Order status: " + data.status;
    const reference = document.createElement("p");
    reference.textContent = "Reference: " + data.id;
    const expiry = document.createElement("p");
    expiry.textContent = data.status === "pending"
      ? "Reserved until " + new Date(data.expires_at).toLocaleString() + ". Awaiting store approval."
      : "Contact the store with this reference for assistance.";
    receipt.replaceChildren(heading, reference, expiry);
    status.textContent = "";
    renderCart();
    receipt.focus();
  }

  async function place(event) {
    event.preventDefault();
    if (submitting || submit.disabled) return;
    if (!pending && !form.reportValidity()) return;
    if (!pending) {
      const fields = Object.fromEntries(new FormData(form));
      if (!challenge || challenge.phone !== fields.phone.trim()) return;
      pending = retryPayload(pending, { ...buildOrder(cart, fields, challenge.requestId), otp: fields.otp });
    }
    submitting = true;
    status.textContent = "Submitting your order…";
    renderCart();
    renderCatalog();
    try {
      const response = await fetch("/shared-stock/data", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Catalog-Key": key },
        credentials: "omit",
        cache: "no-store",
        body: JSON.stringify(pending),
        signal: AbortSignal.timeout(25000),
      });
      if (response.ok) {
        const data = await response.json();
        if (typeof data.id !== "string" || !Number.isFinite(Date.parse(data.expires_at)) ||
            !["pending", "approved", "rejected", "cancelled", "expired", "completed"].includes(data.status)) {
          throw new Error("Unrecognized order response");
        }
        finish(data);
      } else if (response.status === 401) {
        pending = null;
        form.elements.otp.value = "";
        codeStatus.textContent = "Invalid or expired code. Check the code or request a new one.";
        status.textContent = "";
      } else if ([400, 409].includes(response.status)) {
        const data = await response.json();
        const messages = {
          "Insufficient available stock": "Stock has changed. Review your cart and try again.",
          "Pending order already exists": "This WhatsApp number already has a pending order. Contact the store.",
          "Order request conflict": "This request conflicts with an existing order. Contact the store.",
        };
        pending = null;
        status.textContent = messages[data.message] || "Check your details and order quantity.";
      } else if ([403, 404].includes(response.status)) {
        enabled = false;
        status.textContent = "Ordering is currently unavailable. Contact the store before submitting again.";
      } else {
        throw new Error("Order response unavailable");
      }
    } catch {
      status.textContent = "We could not confirm the result. Retry the same order to avoid duplicate reservations.";
    } finally {
      submitting = false;
      renderCart();
      renderCatalog();
      void refresh();
    }
  }

  async function requestCode() {
    if (sendingCode || submitting || pending || !enabled || !form.elements.phone.reportValidity()) return;
    const phone = form.elements.phone.value.trim();
    const candidate = { requestId: crypto.randomUUID(), phone };
    sendingCode = true;
    codeStatus.textContent = "Requesting your code…";
    renderCart();
    renderCatalog();
    try {
      const response = await fetch("/shared-stock/data", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Catalog-Key": key },
        credentials: "omit",
        cache: "no-store",
        body: JSON.stringify({ action: "request-code", ...candidate }),
        signal: AbortSignal.timeout(35000),
      });
      if (response.status === 202 || response.status === 503) {
        challenge = candidate;
        form.elements.otp.value = "";
        codeStatus.textContent = response.status === 202
          ? "Check WhatsApp for your six-digit code. It expires in 5 minutes."
          : "Delivery could not be confirmed. If you receive a code, enter it; otherwise try again in a minute.";
      } else if (response.status === 429) {
        codeStatus.textContent = "Too many requests. Wait before requesting another code.";
      } else {
        codeStatus.textContent = "Could not request a code. Check your number or contact the store.";
      }
    } catch {
      challenge = candidate;
      form.elements.otp.value = "";
      codeStatus.textContent = "Delivery could not be confirmed. If you receive a code, enter it; otherwise try again in a minute.";
    } finally {
      sendingCode = false;
      renderCart();
      renderCatalog();
    }
  }

  codeButton.onclick = requestCode;
  form.elements.phone.addEventListener("input", () => {
    challenge = null;
    form.elements.otp.value = "";
    codeStatus.textContent = "";
    renderCart();
  });
  find("cart-open").onclick = () => { renderCart(); dialog.showModal(); };
  find("cart-close").onclick = () => { if (!submitting) dialog.close(); };
  dialog.addEventListener("cancel", event => { if (submitting) event.preventDefault(); });
  form.elements.fulfillment.onchange = updateAddress;
  form.addEventListener("submit", place);
  updateAddress();
  renderCart();

  return {
    update,
    canAdd: item => enabled && !submitting && !sendingCode && !pending && (cart.get(item.variant)?.quantity || 0) < availablePieces(item) && countItems(cart) < MAX_PIECES,
    isEnabled: () => enabled,
    add: item => change(item, 1),
    quantity: variant => cart.get(variant)?.quantity || 0,
  };
}
