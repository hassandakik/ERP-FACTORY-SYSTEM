import assert from "node:assert/strict";
import test from "node:test";
import { openPhoto } from "../client/public/catalog/catalog-photo.mjs";

const { EventTarget } = globalThis;

test("catalog photo zoom follows pinch, drag and wheel, and resets on close", (t) => {
  const elements = new Map();
  function find(id) {
    if (!elements.has(id)) elements.set(id, new EventTarget());
    return elements.get(id);
  }
  globalThis.document = { getElementById: find };
  globalThis.window = new EventTarget();
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  const stage = find("photo-stage");
  const image = find("photo-detail");
  const dialog = find("viewer");
  Object.assign(stage, {
    style: {},
    clientWidth: 400,
    clientHeight: 400,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    setPointerCapture() {
      return undefined;
    },
  });
  Object.assign(image, {
    naturalWidth: 800,
    naturalHeight: 800,
    style: {},
    removeAttribute(name) {
      delete this[name];
    },
  });
  dialog.showModal = () => image.dispatchEvent(new Event("load"));
  dialog.close = () => dialog.dispatchEvent(new Event("close"));
  const pointer = (type, pointerId, clientX) =>
    stage.dispatchEvent(Object.assign(new Event(type), { button: 0, pointerId, clientX, clientY: 200 }));
  let request;
  openPhoto(new Blob(), "Coat", async (signal) => {
    request = signal;
    return { ok: false };
  });
  pointer("pointerdown", 1, 150);
  pointer("pointerdown", 2, 250);
  pointer("pointermove", 2, 350);
  assert.equal(find("zoom-reset").textContent, "200%");
  pointer("lostpointercapture", 2, 350);
  pointer("pointermove", 1, 180);
  assert.equal(image.style.transform, "translate(80px, 0px) scale(2)");
  stage.dispatchEvent(Object.assign(new Event("wheel"), { clientX: 200, clientY: 200, deltaY: -2000 }));
  assert.equal(find("zoom-reset").textContent, "600%");
  find("zoom-reset").dispatchEvent(new Event("click"));
  assert.equal(image.style.transform, "translate(0px, 0px) scale(1)");
  find("photo-close").dispatchEvent(new Event("click"));
  assert.equal(request.aborted, true);
  assert.equal(image.src, undefined);
  assert.equal(image.style.transform, "");
});
