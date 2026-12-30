"use strict";
const api = window.dakzo;
const $ = (selector) => document.querySelector(selector);
const main = $("main");
let state;
let busy = false;
const icons = {
  user: "M12 3a4 4 0 1 0 .01 0 M4 21v-2a8 6 0 0 1 16 0v2",
  group: "M9 4a3 3 0 1 0 .01 0 M2 20a7 6 0 0 1 14 0 M16 4a3 3 0 0 1 0 6 M18 14q4 1 4 6",
  search: "M10 3a7 7 0 1 0 .01 0 M15 15l6 6",
  print: "M6 8V3h12v5 M6 17H2V8h20v9h-4 M6 14h12v7H6Z",
  sync: "M4 9a8 8 0 0 1 15-2l2 3m0-6v6h-6M20 15a8 8 0 0 1-15 2l-2-3m0 6v-6h6",
  repair: "M21 4l-5 5-3-3 5-5a7 7 0 0 0-9 9l-7 8a3 3 0 0 0 4 4l8-8a7 7 0 0 0 7-10Z",
  reinstall: "M12 1v13m-5-5 5 5 5-5M3 16h18v6H3Z",
  uninstall: "M3 5h18M9 5V2h6v3M5 5l1 17h12l1-17M10 9v9m4-9v9",
};
function icon(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="' +
    icons[name] +
    '"/></svg>'
  );
}
async function downloadPage() {
  try {
    const result = await fetch(
      "https://api.github.com/repos/hassandakik/ERP-FACTORY-SYSTEM/releases/tags/desktop-updates"
    );
    if (!result.ok) return;
    const data = await result.json();
    const versions = data.assets.map((a) => /^DAKZO-Update-(\d+\.\d+\.\d+)\.exe$/.exec(a.name)?.[1]).filter(Boolean);
    const version = versions.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).pop();
    if (version) $("#version").textContent = "Version " + version + "　•　";
    $("#notes p").textContent = data.body;
  } catch {
    $("#notes p").textContent = "Open Windows releases to see the latest changes.";
  }
}
function page(title, body, buttons) {
  main.innerHTML =
    '<div><h1 tabindex="-1">' + title + '</h1><p id="caption"></p></div>' + body + "<footer>" + buttons + "</footer>";
  $("h1").focus({ preventScroll: true });
  $("h1").style.outline = "none";
  main.scrollTop = 0;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
    main.animate(
      [
        { opacity: 0.5, transform: "translateY(8px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 230 }
    );
}
function button(action, label, css = "") {
  return '<button type="button" class="' + css + '" data-action="' + action + '">' + label + "</button>";
}
function welcome() {
  page(
    "Install ERP + Factory",
    '<div class="art welcome"></div>',
    button("install", "Install now", "primary") + button("options", "Advanced options")
  );
  $("#caption").textContent = "Version " + state.version;
}
function options() {
  page(
    "Installation options",
    `
 <div class="row">
 <label><input type="radio" name="scope" value="user">${icon("user")}<strong>Just for me</strong></label>
 <label><input type="radio" name="scope" value="machine">${icon("group")}<strong>Everyone on this PC<small>Admin required</small></strong></label>
 </div><strong>Install location</strong>
 <label><input type="text" aria-label="Install location" readonly><button aria-label="Choose folder" data-action="browse">📁</button></label>
 <label><input type="checkbox" checked> Create a desktop shortcut</label>`,
    button("back", "Back") + button("install", state.installed ? "Upgrade" : "Install", "primary")
  );
  if (state.installed)
    $("#caption").textContent =
      "Version " + state.installed + " is installed. Setup will upgrade it to " + state.version + ".";
  for (const el of document.querySelectorAll("input[name=scope]")) {
    el.checked = el.value === state.scope;
    el.disabled = !!state.installed;
    el.onchange = () => {
      state.scope = el.value;
      state.folder = state[el.value];
      $("input[type=text]").value = state.folder;
    };
  }
  $("input[type=text]").value = state.folder;
  $("[data-action=browse]").disabled = !!state.installed;
}
function progress() {
  page(
    "Installing ERP + Factory",
    '<div class="art progress"></div><div><strong id="percent" style="float:right"></strong><strong id="stage"></strong><progress max="100"></progress><details><summary>Show details</summary><small></small></details></div>',
    button("cancel", "Cancel")
  );
  $("details small").textContent = state.folder;
  report({ percent: 0, stage: "Preparing setup" });
}
function report({ percent, stage, locked }) {
  if (!$("progress")) return;
  $("progress").value = percent;
  $("#percent").textContent = percent + "%";
  $("#stage").textContent = stage;
  $("[data-action=cancel]").disabled = !!locked;
}
function complete() {
  page(
    "ERP + Factory is ready",
    '<div class="art complete"></div><strong id="success"></strong>',
    button("notes", "What’s new", "link") + button("launch", "Open ERP + Factory", "primary")
  );
  $("#success").textContent = "Version " + state.version + " installed successfully.";
}
function update() {
  page(
    "Update ready",
    '<section class="info"><b>What’s new</b></section><strong>Save your work before restarting.</strong>',
    button("close", "Remind me later") + button("restart", "Restart and update", "primary")
  );
  $("#caption").textContent = state.installed + " → " + state.version;
  for (const text of state.notes) {
    const row = document.createElement("p");
    const symbol = /print/i.test(text) ? "print" : /search/i.test(text) ? "search" : "sync";
    row.innerHTML = icon(symbol);
    row.append(document.createTextNode(text));
    $(".info").append(row);
  }
}
function maintenance() {
  const actions = [
    ["repair", "Repair", "Fix missing or damaged files"],
    ["reinstall", "Reinstall", "Install a fresh copy"],
    ["uninstall", "Uninstall", "Remove the application"],
  ];
  page(
    "Manage ERP + Factory",
    actions
      .map(([key, title, caption]) =>
        button(
          key,
          icon(key) + "<span>" + title + "<small>" + caption + "</small></span>",
          key === "uninstall" ? "action danger" : "action"
        )
      )
      .join("") + '<div class="info">ⓘ　Local databases and offline records will be kept.</div>',
    button("close", "Close")
  );
  $("#caption").textContent = "Installed version " + state.installed;
}
function start() {
  if (state.notes) return update();
  if (!state.installed) return welcome();
  if (state.installed === state.version) return maintenance();
  options();
}
async function operate(action) {
  const shortcut = $("input[type=checkbox]")?.checked;
  busy = true;
  if (action === "uninstall") page("Uninstalling ERP + Factory", "<p>Removing application files…</p>", "");
  else progress();
  try {
    const result = await api.run({ action, scope: state.scope, shortcut });
    if (result.cancelled) return start();
    if (action === "uninstall")
      return page("ERP + Factory removed", "<p>Your offline records were kept.</p>", button("close", "Close"));
    complete();
  } finally {
    busy = false;
  }
}
async function click(action) {
  if (action === "cancel") return api.command(action);
  if (busy) return;
  if (action === "back" && state.installed) return api.command("close");
  if (action === "browse") {
    state.folder = await api.browse(state.scope);
    $("input[type=text]").value = state.folder;
    return;
  }
  const screens = { back: welcome, options };
  if (Object.hasOwn(screens, action)) return screens[action]();
  if (["install", "repair", "reinstall", "uninstall"].includes(action)) return operate(action);
  return api.command(action);
}
async function setup() {
  document.body.className = "native";
  $("aside").hidden = false;
  $("header").innerHTML = "DAKZO Systems<nav>" + button("minimize", "−") + button("close", "×") + "</nav>";
  api.progress(report);
  state = await api.init();
  start();
  document.onclick = (e) => {
    const action = e.target.closest("button")?.dataset.action;
    if (action)
      click(action).catch(() =>
        page(
          "Setup could not finish",
          "<p>Close ERP + Factory and retry. Check the folder permissions and use the latest signed download.</p>",
          button("close", "Close")
        )
      );
  };
}
if (api) setup();
else downloadPage();
