/**
 * Full offline mode (Phase E9): every factory write the server declares is
 * either taken offline (server/offline/factoryReplay/factoryOfflineRoutes.ts)
 * or recorded as online-only with a reason (factoryOnlineOnlyRoutes.ts), never
 * both and never neither; no list names a route the server no longer has; and
 * the PC's matcher resolves each listed route to itself (an online-only one to
 * nothing, so it answers 423 on a PC).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { FACTORY_OFFLINE_ROUTES, matchFactoryOfflineRoute } from "../server/offline/factoryReplay/factoryOfflineRoutes";
import { FACTORY_ONLINE_ONLY_ROUTES } from "../server/offline/factoryReplay/factoryOnlineOnlyRoutes";

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : path.endsWith(".ts") ? [path] : [];
  });
}

const DECLARED = new Set<string>();
for (const file of sources("server/routes")) {
  const source = readFileSync(file, "utf8");
  for (const match of source.matchAll(/app\.(post|put|patch|delete)\(\s*"(\/api\/[^"]+)"/g)) {
    DECLARED.add(`${match[1].toUpperCase()} ${match[2]}`);
  }
}
const key = (entry: { method: string; path: string }) => `${entry.method} ${entry.path}`;
const example = (path: string) => path.replace(/:[A-Za-z]+/g, "41");
const offline = new Set(FACTORY_OFFLINE_ROUTES.map(key));
const online = new Set(FACTORY_ONLINE_ONLY_ROUTES.map(key));

describe("PC offline factory coverage", () => {
  it("lists every factory write on exactly one list", () => {
    const factoryWrites = [...DECLARED].filter((route) => route.split(" ")[1].startsWith("/api/factory/"));
    expect(factoryWrites.length).toBeGreaterThan(300);
    const neither = factoryWrites.filter((route) => !offline.has(route) && !online.has(route));
    const both = factoryWrites.filter((route) => offline.has(route) && online.has(route));
    expect(neither).toEqual([]);
    expect(both).toEqual([]);
  });

  it("names no route the server does not declare, and gives each online-only route a reason", () => {
    expect([...offline].filter((route) => !DECLARED.has(route))).toEqual([]);
    expect([...online].filter((route) => !DECLARED.has(route))).toEqual([]);
    for (const entry of FACTORY_ONLINE_ONLY_ROUTES) expect(entry.why.length).toBeGreaterThan(20);
  });

  it("resolves each offline route to itself and each online-only route to nothing", () => {
    const misrouted = FACTORY_OFFLINE_ROUTES.filter((entry) => {
      const found = matchFactoryOfflineRoute(entry.method, example(entry.path));
      return !found || found.route.path !== entry.path;
    }).map(key);
    expect(misrouted).toEqual([]);
    const leaked = FACTORY_ONLINE_ONLY_ROUTES.filter((entry) =>
      matchFactoryOfflineRoute(entry.method, example(entry.path))
    ).map(key);
    expect(leaked).toEqual([]);
  });
});
