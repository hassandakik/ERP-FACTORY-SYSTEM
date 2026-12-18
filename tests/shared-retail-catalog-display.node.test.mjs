import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html = readFileSync(new URL("../client/public/catalog/index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../client/public/catalog/catalog.js", import.meta.url), "utf8");

/** A minimal DOM element: children keep their parent so remove() and insertBefore() move them. */
function node() {
  const self = {
    value: "",
    textContent: "",
    children: [],
    dataset: {},
    parent: null,
    get isConnected() {
      return self.parent !== null;
    },
    // A <select>'s options are its children.
    get options() {
      return self.children;
    },
    setAttribute() {
      return undefined;
    },
    adopt(child) {
      child.parent?.children.splice(child.parent.children.indexOf(child), 1);
      child.parent = self;
      return child;
    },
    append(...children) {
      for (const child of children) self.children.push(self.adopt(child));
    },
    insertBefore(child, reference) {
      self.adopt(child);
      const index = reference ? self.children.indexOf(reference) : -1;
      if (index < 0) self.children.push(child);
      else self.children.splice(index, 0, child);
      return child;
    },
    replaceChildren(...children) {
      for (const child of self.children) child.parent = null;
      self.children = [];
      self.append(...children);
    },
    remove() {
      self.parent?.children.splice(self.parent.children.indexOf(self), 1);
      self.parent = null;
    },
  };
  return self;
}

/** A filter <select> holding only its "All" placeholder option. */
function select() {
  const element = node();
  element.append(node());
  return element;
}

test("shared catalog always hides sold-out variants, including after search and refresh", async () => {
  assert.doesNotMatch(html, /id="stock"|In stock only/);
  const elements = Object.fromEntries([
    ...["search", "count", "grid", "page", "prev", "next", "status"].map((id) => [id, node()]),
    ...["category", "size", "color"].map((id) => [id, select()]),
  ]);
  const variants = new Map();
  const variantOf = (name) => variants.get(name) ?? variants.set(name, variants.size + 1).get(name);
  const item = (name, available) => ({
    variant: variantOf(name),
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
    Option: class {
      constructor(text, value) {
        this.textContent = text;
        this.value = value;
      }
    },
    AbortController,
    AbortSignal,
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
    update: () => undefined,
    quantity: () => 0,
    canAdd: () => false,
    add: () => undefined,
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
