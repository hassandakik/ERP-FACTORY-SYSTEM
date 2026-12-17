import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html = readFileSync(new URL("../client/public/catalog/index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../client/public/catalog/catalog.js", import.meta.url), "utf8");

/** A minimal DOM element: a parent link, ordered children and the properties the catalog writes. */
function node(tagName = "div") {
  return {
    tagName,
    value: "",
    textContent: "",
    children: [],
    dataset: {},
    attributes: {},
    parent: null,
    get options() {
      return this.children;
    },
    get isConnected() {
      return this.parent !== null;
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
    },
    remove() {
      if (!this.parent) return;
      this.parent.children = this.parent.children.filter((child) => child !== this);
      this.parent = null;
    },
    append(...children) {
      for (const child of children) {
        child.remove?.();
        child.parent = this;
        this.children.push(child);
      }
    },
    replaceChildren(...children) {
      for (const child of this.children) child.parent = null;
      this.children = [];
      this.append(...children);
    },
    insertBefore(child, reference) {
      child.remove();
      const index = reference ? this.children.indexOf(reference) : -1;
      child.parent = this;
      if (index < 0) this.children.push(child);
      else this.children.splice(index, 0, child);
      return child;
    },
  };
}

/** A filter <select> starting with its "All" option. */
function select() {
  const element = node("select");
  element.append(option("All", ""));
  return element;
}

function option(text, value) {
  const element = node("option");
  element.textContent = text;
  element.value = value;
  return element;
}

test("shared catalog always hides sold-out variants, including after search and refresh", async () => {
  assert.doesNotMatch(html, /id="stock"|In stock only/);
  const elements = {
    ...Object.fromEntries(
      ["search", "count", "grid", "page", "prev", "next", "status", "viewer"].map((id) => [id, node()])
    ),
    ...Object.fromEntries(["category", "size", "color"].map((id) => [id, select()])),
  };
  let variants = 0;
  const item = (name, available) => ({
    variant: ++variants,
    name,
    available,
    category: "Jacket",
    color: "Black",
    size: "M",
  });
  let data = [item("Sold out jacket", false), item("Available jacket", true)];
  let refresh;
  let requests = 0;
  const context = vm.createContext({
    document: {
      getElementById: (id) => elements[id],
      createElement: node,
      addEventListener() {
        return undefined;
      },
      hidden: false,
    },
    location: { hash: "#test" },
    window: {
      addEventListener() {
        return undefined;
      },
      scrollTo() {
        return undefined;
      },
    },
    IntersectionObserver: class {
      disconnect() {
        return undefined;
      }
      observe() {
        return undefined;
      }
      unobserve() {
        return undefined;
      }
    },
    AbortController,
    AbortSignal,
    Option: function Option(text, value) {
      return option(text, value);
    },
    fetch: async () => {
      requests++;
      return { ok: true, headers: new Headers(), json: async () => data };
    },
    setInterval(fn) {
      refresh = fn;
      return 1;
    },
    clearInterval() {
      return undefined;
    },
  });
  // Isolate the grid from the checkout and photo dialog modules.
  context.createCheckout = () => ({
    isEnabled: () => false,
    quantity: () => 0,
    canAdd: () => false,
    add() {
      return undefined;
    },
    update() {
      return undefined;
    },
  });
  vm.runInContext(script.replace(/^import .*;$/gm, ""), context);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.count.textContent, "1 options");
  assert.equal(elements.grid.children.length, 1);
  assert.equal(elements.grid.children[0].children[1].children[1].textContent, "Available jacket");

  elements.search.value = "sold out";
  elements.search.oninput();
  assert.equal(elements.grid.children.length, 0);
  elements.search.value = "";
  elements.search.oninput();

  data = [item("Available jacket", false), item("Restocked jacket", true)];
  await refresh();
  assert.equal(requests, 2);
  assert.equal(elements.grid.children.length, 1);
  assert.equal(elements.grid.children[0].children[1].children[1].textContent, "Restocked jacket");

  data = Array.from({ length: 51 }, (_, i) => item("Jacket " + i, true)).concat(item("Hidden", false));
  await refresh();
  assert.equal(elements.count.textContent, "51 options");
  assert.equal(elements.grid.children.length, 50);
  elements.next.onclick();
  assert.equal(elements.grid.children.length, 1);
  assert.equal(elements.next.disabled, true);
});
