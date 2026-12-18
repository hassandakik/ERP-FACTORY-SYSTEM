import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const html = readFileSync(new URL("../client/public/catalog/index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../client/public/catalog/catalog.js", import.meta.url), "utf8");

function node() {
  return {
    value: "",
    textContent: "",
    children: [],
    get options() {
      return this.children.length ? this.children : [{ value: "" }];
    },
    dataset: {},
    setAttribute(key, value) {
      this[key] = value;
    },
    insertBefore(child, before) {
      child.remove();
      child.parent = this;
      this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, child);
    },
    remove() {
      if (this.parent) {
        this.parent.children = this.parent.children.filter((entry) => entry !== this);
        this.parent = null;
      }
    },
    append(...children) {
      this.children.push(...children);
    },
    replaceChildren(...children) {
      this.children = children;
    },
  };
}

test("shared catalog always hides sold-out variants, including after search and refresh", async () => {
  assert.doesNotMatch(html, /id="stock"|In stock only/);
  const elements = Object.fromEntries(
    ["category", "size", "color", "search", "count", "grid", "page", "prev", "next", "status"].map((id) => [id, node()])
  );
  const item = (name, available) => ({ variant: name, name, available, category: "Jacket", color: "Black", size: "M" });
  let data = [item("Sold out jacket", false), item("Available jacket", true)];
  let refresh;
  let requests = 0;
  const context = vm.createContext({
    Option: class {
      constructor(text, value) {
        this.text = text;
        this.value = value;
      }
    },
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
      unobserve() {
        return undefined;
      }
      disconnect() {
        return undefined;
      }
      observe() {
        return undefined;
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
  context.createCheckout = () => ({ quantity: () => 0, isEnabled: () => false, update: () => undefined });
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
