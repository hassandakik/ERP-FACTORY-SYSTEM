const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));

function gesture(points) {
  const [a, b = a] = points.values();
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    span: Math.hypot(a.x - b.x, a.y - b.y),
  };
}

export function openPhoto(preview, label, fetchDetail) {
  const find = id => document.getElementById(id);
  const dialog = find("viewer");
  const stage = find("photo-stage");
  const image = find("photo-detail");
  const reset = find("zoom-reset");
  const controller = new AbortController();
  const { signal } = controller;
  const points = new Map();
  let scale = 1;
  let x = 0;
  let y = 0;
  let url = URL.createObjectURL(preview);

  function draw() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!image.naturalWidth || !w || !h) return;
    const fit = Math.min(w / image.naturalWidth, h / image.naturalHeight);
    x = clamp(x, Math.max(0, (image.naturalWidth * fit * scale - w) / 2));
    y = clamp(y, Math.max(0, (image.naturalHeight * fit * scale - h) / 2));
    image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    stage.style.cursor = scale > 1 ? "grab" : "default";
    reset.textContent = Math.round(100 * scale) + "%";
    find("zoom-out").disabled = scale <= 1;
    find("zoom-in").disabled = scale >= 6;
  }

  function zoom(factor, from = { x: 0, y: 0 }, to = from) {
    const next = Math.min(6, Math.max(1, scale * factor));
    x = to.x + (x - from.x) * next / scale;
    y = to.y + (y - from.y) * next / scale;
    scale = next;
    draw();
  }

  function point(event) {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
  }

  function listen(target, type, handler) {
    target.addEventListener(type, handler, { signal, passive: false });
  }

  listen(stage, "pointerdown", event => {
    if (event.button !== 0 || points.size >= 2) return;
    stage.setPointerCapture(event.pointerId);
    points.set(event.pointerId, point(event));
  });
  listen(stage, "pointermove", event => {
    if (!points.has(event.pointerId)) return;
    const before = gesture(points);
    points.set(event.pointerId, point(event));
    const after = gesture(points);
    zoom(before.span ? after.span / before.span : 1, before, after);
  });
  listen(stage, "lostpointercapture", event => points.delete(event.pointerId));
  listen(stage, "wheel", event => {
    event.preventDefault();
    zoom(Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.002)), point(event));
  });
  listen(stage, "dblclick", event => zoom(scale > 1 ? 1 / scale : 2, point(event)));
  listen(find("zoom-in"), "click", () => zoom(1.5));
  listen(find("zoom-out"), "click", () => zoom(1 / 1.5));
  listen(reset, "click", () => zoom(1 / scale));
  listen(find("photo-close"), "click", () => dialog.close());
  listen(window, "resize", draw);
  listen(image, "load", draw);
  listen(dialog, "close", () => {
    controller.abort();
    URL.revokeObjectURL(url);
    image.removeAttribute("src");
    image.style.transform = "";
  });

  image.alt = label;
  image.src = url;
  dialog.showModal();
  fetchDetail(signal).then(async response => {
    if (!response.ok || signal.aborted) return;
    const blob = await response.blob();
    if (signal.aborted) return;
    const detail = new Image();
    const source = URL.createObjectURL(blob);
    try {
      detail.src = source;
      await detail.decode();
      if (signal.aborted) return;
      URL.revokeObjectURL(url);
      url = source;
      image.src = source;
    } finally {
      if (source !== url) URL.revokeObjectURL(source);
    }
  }).catch(() => {
    // Keep the working preview if the larger image is unavailable.
  });
}
