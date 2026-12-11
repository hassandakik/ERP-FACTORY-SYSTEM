import { renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { _testOnly_resetCompanyCacheScope, activateCompanyCacheScope } from "@/lib/companyCacheScope";
import { useSackReviewApproval } from "@/pages/retail/useSackReviewGuard";

afterEach(_testOnly_resetCompanyCacheScope);

it("resumes the same reviewed receipt after refetch and rejects a changed version, revoked grant or unmount", async () => {
  activateCompanyCacheScope(7);
  const initialProps = { allowed: true, version: 1, refreshing: false };
  const ui = renderHook(({ allowed, version, refreshing }) => useSackReviewApproval(7, allowed, version, refreshing), {
    initialProps,
  });
  const first = ui.result.current;
  ui.rerender({ ...initialProps, refreshing: true });
  const duringRefresh = first();
  let completed = false;
  void duringRefresh.then(() => {
    completed = true;
  });
  await Promise.resolve();
  expect(completed).toBe(false);
  ui.rerender(initialProps);
  expect(await duringRefresh).toBe(true);
  ui.rerender({ ...initialProps, refreshing: true });
  const changedDuringRefresh = first();

  const revised = { ...initialProps, version: 2 };
  ui.rerender(revised);
  expect(await changedDuringRefresh).toBe(false);
  const second = ui.result.current;
  ui.rerender({ ...revised, allowed: false });
  expect(await second()).toBe(false);
  ui.rerender(revised);
  expect(await second()).toBe(false);

  const current = ui.result.current;
  ui.unmount();
  expect(await current()).toBe(false);
});
