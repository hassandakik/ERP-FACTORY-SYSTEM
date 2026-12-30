/**
 * Full offline mode: every write the server declares is either taken offline
 * (a recorded request in server/offline/factoryReplay/factoryOfflineRoutes.ts,
 * or one of the PC's own entry kinds) or recorded as online-only with a reason,
 * never both and never neither; no list names a route the server no longer has; and
 * the PC's matcher resolves each listed route to itself (an online-only one to
 * nothing, so it answers 423 on a PC).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  FACTORY_OFFLINE_ROUTES,
  ONLINE_ONLY_ROUTES,
  matchFactoryOfflineRoute,
} from "../server/offline/factoryReplay/factoryOfflineRoutes";
import {
  PC_LOCAL_ALLOWED_WRITES,
  PC_LOCAL_ENTRY_ROUTES,
  PC_LOCAL_EVIDENCE_ROUTES,
} from "../server/offline/pcLocal/localReadOnlyGuard";

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : path.endsWith(".ts") ? [path] : [];
  });
}

/** Every route the server mounts, and those the source declares behind a setting. */
const manifest = JSON.parse(readFileSync("config/route-manifest.json", "utf8")) as { routes: string[] };
const DECLARED = new Set<string>(
  manifest.routes
    .map((route) => route.split(" ").slice(0, 2).join(" "))
    .filter((route) => /^(POST|PUT|PATCH|DELETE) \/api\//.test(route))
);
for (const file of [...sources("server/routes"), "server/edge/operatorRoutes.ts"]) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/app\.(post|put|patch|delete)\(\s*"(\/api\/[^"]+)"/g)) {
    DECLARED.add(`${match[1].toUpperCase()} ${match[2]}`);
  }
}
const key = (entry: { method: string; path: string }) => `${entry.method} ${entry.path}`;
const example = (path: string) => path.replace(/:[A-Za-z]+/g, "41");
const offline = new Set(FACTORY_OFFLINE_ROUTES.map(key));
const online = new Set(ONLINE_ONLY_ROUTES.map(key));

/** Recorded by the PC as entry kinds of their own, not as requests. */
const ownKind = (route: string) => {
  const sample = example(route);
  return (
    PC_LOCAL_ALLOWED_WRITES.has(sample) ||
    PC_LOCAL_ENTRY_ROUTES.has(sample) ||
    PC_LOCAL_EVIDENCE_ROUTES.some((pattern) => pattern.test(sample))
  );
};

describe("PC offline coverage of every write", () => {
  it("decides every write exactly once", () => {
    expect(DECLARED.size).toBeGreaterThan(1000);
    const neither = [...DECLARED].filter((route) => !offline.has(route) && !online.has(route) && !ownKind(route));
    const both = [...DECLARED].filter((route) => online.has(route) && (offline.has(route) || ownKind(route)));
    expect(neither).toEqual([]);
    expect(both).toEqual([]);
  });

  it("names no route the server does not declare, and gives each online-only route a reason", () => {
    expect([...offline].filter((route) => !DECLARED.has(route))).toEqual([]);
    expect([...online].filter((route) => !DECLARED.has(route))).toEqual([]);
    for (const entry of ONLINE_ONLY_ROUTES) expect(entry.why.length).toBeGreaterThan(20);
  });

  it("resolves each offline route to itself and each online-only route to nothing", () => {
    const misrouted = FACTORY_OFFLINE_ROUTES.filter((entry) => {
      const found = matchFactoryOfflineRoute(entry.method, example(entry.path));
      return !found || found.route.path !== entry.path;
    }).map(key);
    expect(misrouted).toEqual([]);
    const leaked = ONLINE_ONLY_ROUTES.filter((entry) =>
      matchFactoryOfflineRoute(entry.method, example(entry.path))
    ).map(key);
    expect(leaked).toEqual([]);
  });

  it("holds merges, bulk deletes and year-end work for approval, and queues what needs the internet", () => {
    const handled = (method: string, path: string) => matchFactoryOfflineRoute(method, path)?.route.handling;
    expect(handled("POST", "/api/stock-items/41/merge")).toBe("review");
    expect(handled("POST", "/api/factory/bale-products/merge")).toBe("review");
    expect(handled("POST", "/api/vouchers/bulk-delete")).toBe("review");
    expect(handled("POST", "/api/ledger-accounts/zero-balances")).toBe("review");
    expect(handled("POST", "/api/factory/send-weekly-report-whatsapp")).toBe("queued");
    expect(handled("POST", "/api/po-import/parse")).toBe("local");
    expect(handled("POST", "/api/factory/label-banners/yellow")).toBeUndefined();
  });
});
