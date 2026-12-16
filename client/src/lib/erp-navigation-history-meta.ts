// Extracted from ./erp-navigation-history.ts to keep that module under the source-size cap.
import { isRecord } from "@shared/typeGuards";
import { captureWorkspaceScroll, type ScrollRegionSnapshot } from "./workspace-scroll-snapshot";

export type WorkspaceMode = "erp" | "factory" | "properties" | "retail" | "pos";

export type ErpHistoryMeta = {
  version: 1;
  mode: WorkspaceMode;
  scope?: string;
  from: string | null;
  entryUrl: string;
  scrollTop: number;
  entryId?: string;
  depth?: number;
  documentId?: string;
  regions?: ScrollRegionSnapshot[];
};

export const ERP_HISTORY_STATE_KEY = "__erpNavigation";
export const ERP_BACK_CONTROL_SELECTOR =
  '[data-page-back-owner="shared"], [data-testid="button-back"], [data-testid^="button-back-to-"], [data-testid^="button-"][data-testid$="-back"]';

export function currentRelativeUrl(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

export function resolveRelativeUrl(url?: string | URL | null): string {
  if (url === undefined || url === null) return currentRelativeUrl();
  const resolved = new URL(String(url), window.location.href);
  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}

export function withMeta(state: unknown, meta: ErpHistoryMeta): Record<string, unknown> {
  return {
    ...(isRecord(state) ? state : {}),
    [ERP_HISTORY_STATE_KEY]: meta,
  };
}

export function getMainScrollTop(): number {
  const main = document.getElementById("main-content");
  return main instanceof HTMLElement ? main.scrollTop : 0;
}

export function modeForUrl(url: string): WorkspaceMode {
  const path = url.split(/[?#]/)[0];
  if (/^\/factory(?:\/|$)/.test(path)) return "factory";
  if (/^\/properties(?:\/|$)/.test(path)) return "properties";
  if (/^\/(?:pos(?:-|\/|$)|retail\/pos(?:\/|$))/.test(path)) return "pos";
  if (/^\/(?:online-)?retail(?:-|\/|$)/.test(path)) return "retail";
  return "erp";
}

export function captureRegions(): ScrollRegionSnapshot[] | undefined {
  const main = document.getElementById("main-content");
  return main ? captureWorkspaceScroll(main) : undefined;
}
