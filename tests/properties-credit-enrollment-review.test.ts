import { it, expect, vi } from "vitest";
import {
  verifiedTestCutoverEvent,
  enrolledHandoverScope,
  handoverReportingPairs,
  reviewEnrollmentCreditPair,
  type EnrollmentReviewContext,
} from "../server/services/intercompany/properties-credit-handover/creditHandoverEnrollmentReview";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";
vi.mock("../server/services/security/transactionCompanyScope", () => ({ assertTransactionCompanyScope: vi.fn() }));

type Enrollment = Parameters<typeof reviewEnrollmentCreditPair>[1];
const scope = { p: 1, f: 2, lock: true };
const child = {
  erpCompanyId: 3,
  formerParentCompanyId: 2,
  newChildCreditAccountId: 4,
  newParentReceivableAccountId: 5,
  formerChildCreditAccountId: 6,
  formerParentReceivableAccountId: 7,
} as Enrollment;
const root = { ...child, erpCompanyId: 2, formerParentCompanyId: null };
const topology = [1, 2, 3].map((id) => ({
  id,
  active: true,
  name: "Company " + id,
  parentCompanyId: id === 1 ? null : 1,
}));
const pair = {
  id: 10,
  erpCompanyId: 3,
  pairKind: "legacy-credit",
  leftCompanyId: 2,
  leftLedgerAccountId: 7,
  rightLedgerAccountId: 6,
};
const next = {
  ...pair,
  id: 11,
  pairKind: "new-credit",
  leftCompanyId: 1,
  leftLedgerAccountId: 5,
  rightLedgerAccountId: 4,
};
const oldLink = {
  id: 20,
  active: true,
  sourceCompanyId: 2,
  sourceLedgerAccountId: 7,
  destCompanyId: 3,
  destLedgerAccountId: 6,
};
const newLink = {
  id: 21,
  active: true,
  sourceCompanyId: 3,
  sourceLedgerAccountId: 4,
  destCompanyId: 1,
  destLedgerAccountId: 5,
};
function database(...results: object[][]) {
  const select: () => object = vi.fn(() => {
    const rows = results.shift();
    if (!rows) throw Error("Unexpected enrollment query");
    const ordered = Object.assign(rows.slice(), { for: vi.fn(() => rows) });
    return {
      from: () => ({ where: () => Object.assign(rows.slice(), { limit: () => rows, orderBy: () => ordered }) }),
    };
  });
  return { select } as EnrollmentReviewContext["tx"];
}
it("requires committed, isolated cutover evidence for exactly this database", async () => {
  const payload = { committed: true, database: "test", productionActivationAuthorized: false };
  await expect(verifiedTestCutoverEvent(database([{ payload }]), scope, "test")).resolves.toEqual({ payload });
  for (const rows of [
    [],
    ...[{ committed: false }, { database: "other" }, { productionActivationAuthorized: true }].map((p) => [
      { payload: { ...payload, ...p } },
    ]),
  ]) {
    await expect(verifiedTestCutoverEvent(database(rows), scope, "test")).rejects.toThrow(/committed test/);
  }
});
it.each([true, false])("requires full enrollment scope and parent topology with lock=%s", async (lock) => {
  const load = (rows: object[], companies: object[], ids = [1, 2, 3]) =>
    enrolledHandoverScope(database(rows, companies), { ...scope, lock }, ids);
  await expect(load([child, root], topology)).resolves.toMatchObject({ ids: [1, 2, 3] });
  await expect(load([], [])).rejects.toThrow(/scope/);
  await expect(load([root, child], topology, [1, 2])).rejects.toThrow(/scope/);
  for (const rows of [[child], [{ ...root, formerParentCompanyId: 3 }]])
    await expect(load(rows, topology)).rejects.toThrow(/parent enrollment/);
  for (const companies of [
    topology.slice(1),
    topology.map((c) => ({ ...c, active: false })),
    topology.map((c) => ({ ...c, parentCompanyId: 2 })),
  ])
    await expect(load([child, root], companies)).rejects.toThrow(/topology/);
});
it("requires the reviewed migration clearing account in the correct direction", async () => {
  const clearing = {
    erpCompanyId: 2,
    pairKind: "migration-clearing",
    leftCompanyId: 1,
    rightCompanyId: 2,
    rightLedgerAccountId: 8,
  };
  await expect(handoverReportingPairs(database([pair, clearing]), scope, [root, child])).resolves.toMatchObject({
    clearing,
  });
  for (const patch of [
    { pairKind: "legacy-credit" },
    { leftCompanyId: 2 },
    { rightCompanyId: 1 },
    { rightLedgerAccountId: null },
  ])
    await expect(handoverReportingPairs(database([{ ...clearing, ...patch }]), scope, [root])).rejects.toThrow(
      /clearing pair/
    );
});
function review({
  enrollment = child,
  links = [oldLink, newLink],
  pairs = [pair, next],
  setting = 4,
  lock = true,
  balance = "0",
  snapshots = [] as object[],
} = {}) {
  const tx = database([{ parentCreditAccountId: setting }], links);
  const ctx: EnrollmentReviewContext = {
    ...scope,
    lock,
    tx,
    day: "2026-01-02",
    pairs: pairs as EnrollmentReviewContext["pairs"],
    topology: topology as EnrollmentReviewContext["topology"],
    balance: async () => ({ signedClosing: balance }),
  };
  return reviewEnrollmentCreditPair(ctx, enrollment, snapshots);
}
it("treats the former parent separately and refuses residual balances", async () => {
  await expect(review({ enrollment: root })).resolves.toBeNull();
  await expect(review({ enrollment: root, balance: "0.01" })).rejects.toThrow(/does not reconcile/);
  await expect(review({ setting: 7 })).rejects.toThrow(/setting changed/);
});
it.each([true, false])("records both directions and retires only active verified links with lock=%s", async (lock) => {
  const snapshots: object[] = [];
  const links = [oldLink, newLink, { ...newLink, id: 99, active: false }];
  await expect(review({ snapshots, links, lock })).resolves.toMatchObject({
    companyId: 3,
    name: "Company 3",
    legacyPairId: 10,
    newPairId: 11,
    retiredLinkIds: [20, 21],
    originalChildAccountId: 6,
    propertiesReceivableId: 5,
  });
  expect(snapshots).toEqual(links);
  expect(assertTransactionCompanyScope).toHaveBeenCalledWith(expect.anything(), 3);
});
it("rejects altered credit identities, missing mappings and extraneous live links", async () => {
  for (const patch of [
    { formerParentCompanyId: 4 },
    { formerChildCreditAccountId: null },
    { formerParentReceivableAccountId: null },
  ])
    await expect(review({ enrollment: { ...child, ...patch } })).rejects.toThrow(/Missing former/);
  for (const patch of [
    { leftCompanyId: 0 },
    { leftLedgerAccountId: 0 },
    { rightLedgerAccountId: 0 },
    { pairKind: "other" },
  ]) {
    for (const pairs of [
      [{ ...pair, ...patch }, next],
      [pair, { ...next, ...patch }],
    ])
      await expect(review({ pairs })).rejects.toThrow(/reporting pair/);
  }
  for (const links of [[oldLink], [newLink], [oldLink, newLink, { ...oldLink, destCompanyId: 4 }]])
    await expect(review({ links })).rejects.toThrow(/Unresolved/);
});
