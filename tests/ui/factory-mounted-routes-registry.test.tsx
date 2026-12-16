/**
 * Every route the Factory route table mounts (as a Developer, who sees all of
 * them) resolves to an entry in the shared Factory access registry, including
 * detail and compatibility routes. The mounted paths are collected by
 * rendering the real route table with a recording Route.
 */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mounted = vi.hoisted(() => [] as string[]);
vi.mock("wouter", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wouter")>()),
  Switch: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Route: ({ path }: { path?: string }) => {
    if (path) mounted.push(path);
    return null;
  },
  Redirect: () => null,
}));

import { FactoryRoutes } from "@/components/FactoryRoutes";
import { resolveFactoryPage } from "@shared/factoryAccessRegistry";

afterEach(() => cleanup());

describe("Factory mounted routes", () => {
  it("resolves every mounted Factory route through the access registry", () => {
    render(
      <FactoryRoutes
        user={{ id: "u1", username: "developer", role: "Developer" }}
        myAccess={{ fullAccess: true, pageKeys: [], hiddenCostFields: [] }}
        factoryDefaultPage="/factory/dashboard"
      />
    );
    const factoryRoutes = mounted.filter((path) => path.startsWith("/factory/"));
    expect(factoryRoutes.length).toBeGreaterThan(100);
    expect(factoryRoutes.filter((route) => resolveFactoryPage(route) === null)).toEqual([]);
  });
});
