import { escapeHtml } from "@shared/escapeHtml";
import { SAMPLE_COMPANY } from "./stagingAccounts";

export interface HomeView {
  readonly username: string;
  readonly isAdmin: boolean;
  readonly csrfToken: string;
  readonly companyId: number;
  readonly toolCount: number;
  readonly mcpAddress: string;
  readonly stopped: boolean;
  readonly notice?: string;
}

function page(title: string, body: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(title)}</title></head><body><h1>${escapeHtml(title)}</h1><p><strong>Test service. Made-up data only. The AI can look things up but cannot change anything.</strong></p>${body}</body></html>`;
}

const message = (text?: string) => (text ? `<p role="status">${escapeHtml(text)}</p>` : "");

export function signInPage(error?: string) {
  return page(
    "AI connector test: sign in",
    `${message(error)}<form method="post" action="/staging/sign-in"><p><label>Username<br><input name="username" autocomplete="username" required></label></p><p><label>Password<br><input name="password" type="password" autocomplete="current-password" required></label></p><button>Sign in</button></form>`
  );
}

function action(csrf: string, path: string, label: string, fields: Record<string, string> = {}) {
  const hidden = Object.entries({ csrf, ...fields })
    .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
    .join("");
  return `<form method="post" action="/staging/${path}">${hidden}<button>${escapeHtml(label)}</button></form>`;
}

function adminControls(view: HomeView) {
  return (
    `<h2>Test staff access</h2><p>The test staff account can connect an AI only while access is on. Turning it off cuts existing connections at once.</p>` +
    action(view.csrfToken, "enrollment", "Turn access on", { enabled: "true" }) +
    action(view.csrfToken, "enrollment", "Turn access off", { enabled: "false" }) +
    `<h2>Emergency stop</h2><p>Stops every AI request until the service is restarted.</p>` +
    action(view.csrfToken, "stop", "Stop the connector")
  );
}

export function homePage(view: HomeView) {
  const staff = `<p>Connect Claude or ChatGPT to <code>${escapeHtml(view.mcpAddress)}</code>, then approve the request on this site while signed in as the test staff account.</p>`;
  return page(
    "AI connector test",
    `${message(view.notice)}<p>Signed in as <strong>${escapeHtml(view.username)}</strong>.</p>` +
      `<ul><li>Connector: ${view.stopped ? "stopped" : "running"}</li><li>Read-only tools: ${view.toolCount}</li><li>Company: ${escapeHtml(SAMPLE_COMPANY.name)}, company number ${view.companyId}</li></ul>` +
      (view.isAdmin ? adminControls(view) : staff) +
      action(view.csrfToken, "sign-out", "Sign out")
  );
}
