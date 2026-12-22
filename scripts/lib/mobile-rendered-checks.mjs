/**
 * In-page checks for the rendered phone audit (scripts/audit-mobile-rendered.mjs).
 *
 * `measureMobileScreen` runs inside the page (it is passed to `page.evaluate`), so it may only use
 * browser APIs. Each finding is { kind, detail }. Kinds match docs/ui/mobile-audit-2026-12-round-3.md:
 * page-sideways, offscreen, overlap, text-spill, date-clipped, tall-header, single-tab, tab-offscreen,
 * tab-text-overflow, covered, squeezed-scroller, inner-scroll, wide-table, small-text, tiny-target,
 * unnamed-button, ragged-row. `measureBottomClearance` scrolls to the end and reports a last row that
 * stays under the shell's bottom navigation.
 */
export function measureMobileScreen() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const findings = [];
  const add = (kind, detail) => findings.push({ kind, detail });
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el);
    if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) return false;
    if (el.closest('[aria-hidden="true"], .sr-only, [hidden], table[data-mobile-cards="true"] > thead')) return false;
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const ps = getComputedStyle(p);
      if (ps.clipPath && ps.clipPath.startsWith("inset(50%")) return false;
      if (p !== el && ps.overflow === "hidden" && p.getBoundingClientRect().width <= 1) return false;
    }
    return true;
  };
  const label = (el) => {
    const t = (el.getAttribute("data-testid") || el.getAttribute("aria-label") || el.textContent || el.tagName)
      .trim()
      .replace(/\s+/g, " ");
    return t.slice(0, 50);
  };
  const inHScroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if ((s.overflowX === "auto" || s.overflowX === "scroll") && p.scrollWidth > p.clientWidth + 1) return p;
    }
    return null;
  };
  const inDialog = (el) => Boolean(el.closest('[role="dialog"], [role="alertdialog"]'));
  const fixedAncestor = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === "fixed" || pos === "sticky") return p;
    }
    return null;
  };
  const main = document.getElementById("main-content") || document.body;

  // 1. Sideways page scroll
  const docOver = document.documentElement.scrollWidth - W;
  if (docOver > 1) add("page-sideways", `document ${docOver}px wider than viewport`);
  if (main.scrollWidth > main.clientWidth + 1 && getComputedStyle(main).overflowX !== "hidden")
    add("page-sideways", `#main-content scrolls sideways by ${main.scrollWidth - main.clientWidth}px`);

  const controls = [...main.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role="button"], [role="tab"], [role="combobox"]')].filter(visible).filter((el) => !inDialog(el));

  // 2. Off-screen controls (not inside an intentional sideways scroller)
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    if ((r.right > W + 1 || r.left < -1) && !inHScroller(el)) add("offscreen", `${label(el)} at x=${Math.round(r.left)}..${Math.round(r.right)}`);
  }

  // 3. Overlapping controls
  const rects = controls.map((el) => ({ el, r: el.getBoundingClientRect() }));
  let overlaps = 0;
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 4 && h > 4 && Boolean(fixedAncestor(a.el)) === Boolean(fixedAncestor(b.el))) {
        // ignore label-wrapped inputs and things inside the same control group
        if (a.el.closest("label") && a.el.closest("label") === b.el.closest("label")) continue;
        overlaps++;
        if (overlaps <= 6) add("overlap", `${label(a.el)} ⟷ ${label(b.el)} (${Math.round(w)}x${Math.round(h)})`);
      }
    }
  }

  // 4. Text spilling out of its box (leaf-ish text elements, not ellipsised, not scrollers)
  let spills = 0;
  for (const el of main.querySelectorAll("span, p, div, h1, h2, h3, h4, label, td, th, button, a")) {
    if (!visible(el) || inDialog(el)) continue;
    if ([...el.children].some((c) => c.textContent.trim())) continue;
    if (!el.textContent.trim()) continue;
    const s = getComputedStyle(el);
    if (s.overflow !== "visible" || s.textOverflow === "ellipsis") continue;
    if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && !inHScroller(el)) {
      spills++;
      if (spills <= 6) add("text-spill", `"${label(el)}" ${el.scrollWidth}/${el.clientWidth}px`);
    }
  }

  // 5. Date/month/time inputs too narrow for value + icon
  for (const el of main.querySelectorAll('input[type=date], input[type=month], input[type=time], input[type="datetime-local"]')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const min = el.type === "month" ? 124 : el.type === "time" ? 96 : 140;
    if (r.width < min) add("date-clipped", `${el.type} input ${Math.round(r.width)}px (${label(el)})`);
  }

  // 6. Header height
  const header = main.querySelector("[data-page-header], header");
  if (header && visible(header)) {
    const r = header.getBoundingClientRect();
    if (r.height > H * 0.42) add("tall-header", `header ${Math.round(r.height)}px (${Math.round((r.height / H) * 100)}%)`);
  }

  // 7. Tab strips: single tab, tabs off-screen in a non-scrolling list
  for (const list of main.querySelectorAll('[role="tablist"]')) {
    if (!visible(list)) continue;
    const tabs = [...list.querySelectorAll('[role="tab"]')].filter(visible);
    const allTabs = list.querySelectorAll('[role="tab"]').length;
    if (tabs.length === 1 && allTabs === 1) add("single-tab", `tab strip with one tab "${label(tabs[0])}"`);
    const lr = list.getBoundingClientRect();
    const s = getComputedStyle(list);
    const scrolls = (s.overflowX === "auto" || s.overflowX === "scroll") && list.scrollWidth > list.clientWidth;
    for (const t of tabs) {
      const r = t.getBoundingClientRect();
      if ((r.right > Math.min(lr.right, W) + 1 || r.left < Math.max(lr.left, 0) - 1) && !scrolls && !inHScroller(t))
        add("tab-offscreen", `tab "${label(t)}" outside its strip`);
      if (t.scrollWidth > t.clientWidth + 2) add("tab-text-overflow", `tab "${label(t)}" text ${t.scrollWidth}/${t.clientWidth}`);
    }
  }

  // 8. Fixed / sticky elements covering visible buttons
  let covered = 0;
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue;
    const cx = Math.min(Math.max(r.left + r.width / 2, 1), W - 1);
    const cy = Math.min(Math.max(r.top + r.height / 2, 1), H - 1);
    const top = document.elementFromPoint(cx, cy);
    if (!top || el.contains(top) || top.contains(el)) continue;
    let fixed = null;
    for (let p = top; p && p !== document.body; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === "fixed" || pos === "sticky") { fixed = p; break; }
    }
    const fr = fixed ? fixed.getBoundingClientRect() : null;
    const bottomBar = fr && fr.bottom >= H - 2 && fr.top > H * 0.5;
    if (fixed && !fixed.contains(el) && getComputedStyle(fixed).pointerEvents !== "none" && !bottomBar) {
      covered++;
      if (covered <= 4) add("covered", `${label(el)} under ${fixed.tagName.toLowerCase()}.${String(fixed.className).split(" ").slice(0, 3).join(".")}`);
    }
  }

  // 9. Squeezed scrollers and inner scroll traps
  for (const el of main.querySelectorAll("*")) {
    const s = getComputedStyle(el);
    if (s.overflowY !== "auto" && s.overflowY !== "scroll") continue;
    if (!visible(el) || inDialog(el)) continue;
    const extra = el.scrollHeight - el.clientHeight;
    if (extra <= 10) continue;
    if (el.clientHeight < 50) add("squeezed-scroller", `${el.tagName.toLowerCase()} ${el.clientHeight}px tall with ${el.scrollHeight}px content`);
    else if (el !== main && el.clientHeight < H * 0.6 && extra > 120 && !el.closest('[role="listbox"], [cmdk-list]'))
      add("inner-scroll", `${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 2).join(".")} ${el.clientHeight}px box, ${extra}px hidden`);
  }

  // 10. Desktop tables wider than the screen (table mode, not cards)
  for (const t of main.querySelectorAll("table")) {
    if (!visible(t) || inDialog(t)) continue;
    const r = t.getBoundingClientRect();
    const box = t.parentElement.getBoundingClientRect();
    if (r.width > Math.min(box.width, W) + 8) add("wide-table", `table ${Math.round(r.width)}px in ${Math.round(Math.min(box.width, W))}px`);
  }

  // 11. Small text and tiny tap targets, unnamed icon buttons (counts)
  let small = 0, tiny = 0, unnamed = 0;
  for (const el of main.querySelectorAll("span, p, div, td, th, label, a, button")) {
    if (!visible(el) || inDialog(el)) continue;
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 11) small++;
  }
  for (const el of controls) {
    const r = el.getBoundingClientRect();
    if ((r.height < 24 || r.width < 24) && el.tagName !== "INPUT" && !el.closest("table")) tiny++;
    if ((el.tagName === "BUTTON" || el.getAttribute("role") === "button") && !el.textContent.trim() && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby") && !el.title) unnamed++;
  }
  if (small) add("small-text", `${small} text nodes under 11px`);
  if (tiny) add("tiny-target", `${tiny} controls under 24px`);
  if (unnamed) add("unnamed-button", `${unnamed} icon buttons without a name`);

  // 12. Ragged rows: a single small control alone on a row of a wrapping flex toolbar
  let ragged = 0;
  for (const row of main.querySelectorAll("div")) {
    const s = getComputedStyle(row);
    if (s.display !== "flex" || s.flexWrap !== "wrap" || !visible(row)) continue;
    const kids = [...row.children].filter(visible);
    if (kids.length < 3) continue;
    const tops = new Map();
    for (const k of kids) {
      const t = Math.round(k.getBoundingClientRect().top);
      tops.set(t, (tops.get(t) || 0) + 1);
    }
    if (tops.size > 1 && [...tops.values()].at(-1) === 1) {
      const last = kids.at(-1).getBoundingClientRect();
      if (last.width < row.getBoundingClientRect().width * 0.6) ragged++;
    }
  }
  if (ragged) add("ragged-row", `${ragged} wrapped toolbars with one control alone on the last line`);

  return { findings, title: document.title, path: location.pathname + location.search };
}

export async function measureBottomClearance(page) {
  return page.evaluate(async () => {
    const main = document.getElementById("main-content");
    const nav = document.querySelector('[data-testid$="mobile-bottom-nav"], [data-testid$="bottom-nav"]');
    if (!main || !nav) return null;
    const scroller = main.scrollHeight > main.clientHeight + 2 ? main : document.scrollingElement;
    scroller.scrollTop = scroller.scrollHeight;
    await new Promise((r) => setTimeout(r, 150));
    const navTop = nav.getBoundingClientRect().top;
    const shown = (e) => {
      const r = e.getBoundingClientRect();
      if (r.height <= 0 || r.width <= 0) return false;
      if (e.closest('.sr-only, [aria-hidden="true"], [hidden], [role="dialog"]')) return false;
      for (let p = e; p && p !== main; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.position === "fixed" || cs.position === "sticky" || cs.visibility === "hidden" || cs.display === "none") return false;
        if (cs.clipPath && cs.clipPath.startsWith("inset(50%")) return false;
      }
      return true;
    };
    const items = [...main.querySelectorAll("tr, li, [data-testid^='row-'], [data-testid^='card-'], button, a")].filter(shown);
    let lowest = 0;
    for (const e of items) lowest = Math.max(lowest, e.getBoundingClientRect().bottom);
    return lowest > navTop + 2 ? { hidden: Math.round(lowest - navTop) } : null;
  });
}
