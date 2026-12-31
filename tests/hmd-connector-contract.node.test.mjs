import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {
  checkConnectorContract,
  reconcileRoutes,
  verifyAccountTwoFactorDelta,
  verifyAttendanceDelta,
  verifyLabelArtworkCompany,
  verifyPartialReturnReplayPreviewDelta,
  verifyPartialReturnReplayApplyDelta,
  verifyJnahSelfRoleReadDelta,
  verifyPosTempPdfRemoval,
  verifyPrintSettingsAuthorizationDelta,
  verifyRouteGuardTightening,
  verifyChatAttachmentDelta,
  verifyConnectorAdministrationDelta,
  verifyCompanyReach,
  verifyShopTillRefusals,
  verifySignInDelta,
  verifyFactoryIntelligenceDelta,
  verifyTransferConfirmationDelta,
} from "../scripts/lib/hmd-connector-contract.mjs";

const sha = "a".repeat(40);
const paths = [
  "config/route-manifest.json",
  "config/route-access-manifest.json",
  "config/ratchets.json",
  "shared/permissions-v2-page-catalog.json",
  "shared/access-control-v2-route-review.json",
  "shared/effectivePermissions.ts",
  "server/aiAgentToolsModel.ts",
];
function fixture() {
  const baseline = { routeCount: 2, routes: ["GET /api/a [old]", "POST /api/b [auth]"] };
  const access = {
    routeCount: 3,
    routes: [
      { id: "GET /api/a#1", guards: "new" },
      { id: "GET /api/c#1", guards: "auth" },
      { id: "POST /api/b#1", guards: "auth" },
    ],
  };
  const ratchets = {
    ratchets: {
      "ci-ratchet-allowances": {
        routeManifestAdditions: ["GET /api/c [auth]"],
        routeManifestReplacements: [{ expected: "GET /api/a [old]", actual: "GET /api/a [new]" }],
        routeManifestMountAdditions: [],
      },
    },
  };
  return {
    pin: { schemaVersion: 1, repository: "hassandakik/hmd-system-connector", connectorCommit: sha },
    sourceLock: {
      erpRepository: "hassandakik/ERP-FACTORY-SYSTEM",
      erpCommit: sha,
      sources: paths.map((path) => ({ path, blobSha: sha })),
    },
    navigation: { erpCommit: sha, sources: [] },
    permissionSources: { erpCommit: sha, files: [] },
    reconciliation: { erpCommit: sha, sources: [], ...reconcileRoutes(baseline, access, ratchets) },
    baseline,
    access,
    ratchets,
    blobSha: () => sha,
  };
}
test("accepts exact source hashes and reviewed route deltas", () =>
  assert.equal(checkConnectorContract(fixture()).checkedSources, 6));
for (const [name, mutate] of [
  [
    "stale source",
    (v) => {
      v.blobSha = (p) => (p === paths[0] ? "b".repeat(40) : sha);
    },
  ],
  [
    "unpinned connector",
    (v) => {
      v.pin.connectorCommit = "main";
    },
  ],
  [
    "missing required evidence",
    (v) => {
      v.sourceLock.sources.pop();
    },
  ],
  [
    "mixed revisions",
    (v) => {
      v.navigation.erpCommit = "b".repeat(40);
    },
  ],
  [
    "unreviewed guard",
    (v) => {
      v.access.routes[2].guards = "other";
    },
  ],
  [
    "unreviewed route order",
    (v) => {
      v.access.routes.reverse();
    },
  ],
  [
    "unconsumed allowance",
    (v) => {
      v.ratchets.ratchets["ci-ratchet-allowances"].routeManifestAdditions.push("GET /api/z [auth]");
    },
  ],
])
  test("rejects " + name, () => {
    const input = fixture();
    mutate(input);
    assert.throws(() => checkConnectorContract(input));
  });

// The connector's own switch and named people, undone before older evidence is read.
const administrationReview = {
  base: "e0c712077443f5f70c45c0f2657d236311d5b734",
  enabled: false,
  ids: [
    "GET /api/admin/ai-connector#1",
    "POST /api/admin/ai-connector/switch#1",
    "POST /api/admin/ai-connector/access#1",
  ],
  sources: [{ path: "config/route-access-manifest.json", blobSha: "d54d0b403634b144b104ff687aa118fb4786a622" }],
};
/** The record reviewed just before this one: the stock transfer confirmation. */
const beforeAdministrationReview = {
  sources: [{ path: "config/route-access-manifest.json", blobSha: "25c401e7b8b93fda4ee7d1f924c96145f84cfd12" }],
};
const readErp = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const administrationDelta = verifyConnectorAdministrationDelta(
  administrationReview,
  beforeAdministrationReview,
  readErp
);
const readCurrent = administrationDelta.read;
const accessPath = "config/route-access-manifest.json";
const historicalBase = "5a48dff5533d58a62ae341d3f5b3c86d89ba3191";
const artworkAccess = {
  base: historicalBase,
  sources: [{ path: accessPath, blobSha: "573eadd218404aee7056645f7a4706692189b66a" }],
};
const replayPreview = {
  base: historicalBase,
  enabled: false,
  ids: ["GET /api/intercompany-container-trading/linked-trades/:tradeId/partial-return-replay-preview#1"],
  sources: [{ path: accessPath, blobSha: "60f2743236a9e501ffedc4f01a29b73c70710fe7" }],
};
const replayApply = {
  base: historicalBase,
  enabled: false,
  ids: ["POST /api/intercompany-container-trading/linked-trades/:tradeId/partial-return-replay-apply#1"],
  sources: [{ path: accessPath, blobSha: "8ae845567d6d744da4b606c468b4fd91f4e69b00" }],
};
const ownRoleRead = {
  base: "e0c712077443f5f70c45c0f2657d236311d5b734",
  enabled: false,
  ids: ["GET /api/auth/me/jnah-correction-memberships#1"],
  sources: [{ path: accessPath, blobSha: "49b8e20bddc231ce58181e9640de79b453f66f49" }],
};
const guardChange = (id, previous, current) => ({ id, previous, current });
const asked = (id, previous, after) =>
  guardChange(id, previous, previous.replace(after, `${after}transferConfirmation > `));
const nonPos = "requireAuth > requireNonPOS > <anonymous>";
const validated = "requireAuth > validateRequest > <anonymous>";
const monthVouchers = "stock-items/:stockItemId/vouchers/:year/:month#1";
const transferRoutes = [
  "GET /api/auth/system-availability#1",
  "POST /api/admin/system-availability#1",
  "POST /api/stock-transfers/:transferId/draft-revisions#1",
];
const transferConfirmation = {
  base: ownRoleRead.base,
  enabled: false,
  additions: transferRoutes,
  baselineAdditions: transferRoutes.slice(0, 2),
  mountAdditions: ["USE / [systemAvailabilityBoundary]"],
  guardChanges: [
    guardChange(
      "PUT /api/stock-transfers/:id#1",
      validated,
      "requireAuth > transferConfirmation > validateRequest > authorizeDraftEdit > <anonymous>"
    ),
    asked("PATCH /api/vouchers/:id/transfer#2", nonPos, "requireAuth > "),
    asked("POST /api/vouchers/:id/finalize#2", nonPos, "requireAuth > "),
    asked("POST /api/stock-transfers/:id/approve#1", `${nonPos} > validateRequest > <anonymous>`, "requireAuth > "),
    asked("POST /api/stock-transfers#1", validated, "validateRequest > "),
    asked("POST /api/stock-transfer-orders#1", validated, "validateRequest > "),
    guardChange(
      `GET /api/offline-reports/location-stock-movements/:locationId/${monthVouchers}`,
      `${nonPos} > <anonymous> > <anonymous>`,
      `<anonymous> > ${nonPos} > <anonymous> > replyOfflineMonthVouchers`
    ),
    guardChange(
      `GET /api/locations/:locationId/${monthVouchers}`,
      "requireAuth > <anonymous>",
      "<anonymous> > requireAuth > replyMonthVouchers"
    ),
  ],
  sourceChanges: [
    {
      path: "client/src/App.tsx",
      previousBlobSha: "8e2c3f92af2bde12633c5280063dd880d2bd11ec",
      blobSha: "c4e167c40345e20b630591c49e7f0e6e884bcbdf",
    },
  ],
  sources: [
    { path: "config/route-manifest.json", blobSha: "cb1d10a1394b29151700b5a6fc4f00499bf6efed" },
    { path: accessPath, blobSha: "25c401e7b8b93fda4ee7d1f924c96145f84cfd12" },
  ],
};
const beforeTransferSources = [
  { path: "config/route-manifest.json", blobSha: "a1b51c45bea17cf74271cd4071fc2b6b359d3a02" },
  ...ownRoleRead.sources,
];
const beforeTransferConfirmation = verifyTransferConfirmationDelta(
  transferConfirmation,
  [{ sources: beforeTransferSources }],
  readCurrent
);
const beforeOwnRole = verifyJnahSelfRoleReadDelta(ownRoleRead, replayApply, beforeTransferConfirmation.read);
const beforeApply = verifyPartialReturnReplayApplyDelta(replayApply, replayPreview, beforeOwnRole.read);
// Older exact fixtures operate against their verified prior bytes, after undoing
// each subsequently reviewed non-tool route in reverse order.
const read = verifyPartialReturnReplayPreviewDelta(replayPreview, artworkAccess, beforeApply.read).read;
test("transfer confirmation review accepts only its exact routes and guard steps", () => {
  const earlier = [{ sources: beforeTransferSources }];
  const lock = { sources: structuredClone(beforeTransferSources) };
  const registrations = { baselineRegistrations: 2658, accessRegistrations: 2694 };
  const reviewed = { reviewedAdditions: 36, reviewedGuardReplacements: 38 };
  const reconciliation = { sources: structuredClone(beforeTransferSources), ...registrations, ...reviewed };
  const [{ path, previousBlobSha, blobSha }] = transferConfirmation.sourceChanges;
  const pages = [{ path, blobSha: previousBlobSha }];
  beforeTransferConfirmation.apply(lock, reconciliation, [pages]);
  assert.deepEqual(pages, [{ path, blobSha }]);
  assert.deepEqual(lock.sources, transferConfirmation.sources);
  const { sources, ...counts } = reconciliation;
  assert.deepEqual(sources, transferConfirmation.sources);
  assert.deepEqual(Object.values(counts), [2660, 2697, 37, 46]);
  // Any other earlier page source is unreviewed.
  assert.throws(() => beforeTransferConfirmation.apply(lock, reconciliation, [[{ path, blobSha: sha }]]));
  const refuses = (change, readFile = readCurrent) => {
    const review = structuredClone(transferConfirmation);
    change(review);
    assert.throws(() => verifyTransferConfirmationDelta(review, earlier, readFile));
  };
  refuses((review) => (review.enabled = true));
  refuses((review) => review.additions.push("GET /api/users#1"));
  refuses((review) => (review.guardChanges[0].previous = "validateRequest > <anonymous>"));
  refuses((review) => (review.guardChanges[0].id = "PUT /api/ledger-accounts/:id#1"));
  refuses(
    () => undefined,
    (file) => readCurrent(file).replace("transferConfirmation", "unverifiedHandler")
  );
});

test("the connector's own switch and named people stay outside the connector", () => {
  const lock = { sources: structuredClone(beforeAdministrationReview.sources) };
  const reconciliation = { ...structuredClone(lock), reviewedAdditions: 37, accessRegistrations: 2697 };
  administrationDelta.apply(lock, reconciliation);
  assert.deepEqual(lock.sources, administrationReview.sources);
  assert.deepEqual([reconciliation.reviewedAdditions, reconciliation.accessRegistrations], [40, 2700]);
  const refuses = (edit, read = readErp) =>
    assert.throws(() =>
      verifyConnectorAdministrationDelta({ ...administrationReview, ...edit }, beforeAdministrationReview, read)
    );
  refuses({ enabled: true });
  refuses({ ids: administrationReview.ids.slice(1) });
  refuses({}, (file) => readErp(file).replace("requirePasswordToOpen > ", ""));
});

test("private Jnah own-role read rejects any unreviewed route or enabled connector action", () => {
  const lock = { sources: structuredClone(replayApply.sources) };
  const reconciliation = {
    sources: structuredClone(replayApply.sources),
    reviewedAdditions: 35,
    accessRegistrations: 2693,
  };
  beforeOwnRole.apply(lock, reconciliation);
  assert.deepEqual(lock.sources, ownRoleRead.sources);
  assert.equal(reconciliation.reviewedAdditions, 36);
  assert.equal(reconciliation.accessRegistrations, 2694);
  assert.throws(() =>
    verifyJnahSelfRoleReadDelta({ ...ownRoleRead, enabled: true }, replayApply, beforeTransferConfirmation.read)
  );
  assert.throws(() =>
    verifyJnahSelfRoleReadDelta(
      { ...ownRoleRead, ids: ["GET /api/users#1"] },
      replayApply,
      beforeTransferConfirmation.read
    )
  );
  assert.throws(() =>
    verifyJnahSelfRoleReadDelta(ownRoleRead, replayApply, (file) =>
      beforeTransferConfirmation.read(file).replace("readOwnCorrectionMemberships", "unverifiedHandler")
    )
  );
});

const ids = JSON.parse(read("config/route-access-manifest.json"))
  .routes.map((r) => r.id)
  .filter(
    (id) =>
      id.includes(" /iclock/") ||
      id.includes("/settings/attendance-devices#") ||
      id.includes("/settings/machine-attendance#")
  );
const sources = [
  { path: "config/route-access-manifest.json", blobSha: "5feacb51c5190be892a4daf688d8fc1299d3d01e" },
  { path: "config/route-manifest.json", blobSha: "5618aec05c02bd8a36eb30a337b2664ec03720c6" },
];
const review = {
  base: "fixture",
  enabled: false,
  ids,
  sources: [
    { path: "config/route-access-manifest.json", blobSha: "bcaaca0be3431d75e6c9c2417f5965a0c02fcb0c" },
    { path: "config/route-manifest.json", blobSha: "af8fdd2f34420a3594d9462a60f940266135d5b0" },
  ],
};
const intelligenceReview = {
  base: "fixture",
  enabled: false,
  ids: JSON.parse(read("config/route-access-manifest.json"))
    .routes.map((r) => r.id)
    .filter((id) => id.includes("/api/factory/intelligence-suite/")),
  sources: [{ path: "config/route-access-manifest.json", blobSha: "1a0462b5191926f75533fb118f56385a1e448b37" }],
  sourceChanges: [
    { path: "client/src/components/FactoryPartiesAndAdminRoutes.tsx", previousBlobSha: sha, blobSha: "b".repeat(40) },
    { path: "shared/factoryAccessRegistry.ts", previousBlobSha: sha, blobSha: "c".repeat(40) },
  ],
};
const signInReview = {
  base: "fixture",
  enabled: false,
  additions: [
    "POST /api/auth/2fa/enroll/start#1",
    "POST /api/auth/2fa/enroll/confirm#1",
    "POST /api/auth/2fa/verify#1",
  ],
  guardChanges: [
    ["POST /api/auth/passkey/register/options#1", "requireAuth", "requireAuth > requireFreshPasswordProof"],
    ["POST /api/auth/passkey/register/verify#1", "requireAuth", "requireAuth > requireFreshPasswordProof"],
    ["POST /api/auth/passkey/authenticate/verify#1", "", "limitPasskeySignIn > "],
    ["DELETE /api/auth/passkey/:id#1", "requireAuth", "requireAuth > requireFreshPasswordProof"],
  ].map(([id, before, after]) => ({
    id,
    previous: (before ? before + " > " : "") + "validateRequest > <anonymous>",
    current: (after.endsWith("> ") ? after : after + " > ") + "validateRequest > <anonymous>",
  })),
  sources: [
    { path: "config/route-access-manifest.json", blobSha: "3684eaf6b28e0551391d4a52b9ae33ff0554b86f" },
    { path: "config/route-manifest.json", blobSha: "6d5dc4de76fed64d7334eda9f2583887c42a1d7d" },
  ],
};
const accountTwoFactorReview = {
  base: "fixture",
  enabled: false,
  additions: [
    "GET /api/auth/2fa/status#1",
    "POST /api/auth/2fa/setup/start#1",
    "POST /api/auth/2fa/setup/confirm#1",
    "POST /api/auth/2fa/recovery-codes#1",
    "DELETE /api/auth/2fa#1",
    "DELETE /api/admin/users/:userId/two-factor#1",
  ],
  guardChanges: [],
  sources: [
    { path: "config/route-access-manifest.json", blobSha: "f2f6591d1293aa066a652d3fab74c6002b0908f1" },
    { path: "config/route-manifest.json", blobSha: "5bb5a591147e39ab0beca0761cfee7bb9ead9bb5" },
  ],
};
const printSettingsReview = {
  base: "fixture",
  enabled: false,
  additions: ["POST /api/factory/print-settings-authorize#1"],
  guardChanges: [],
  sources: [
    { path: "config/route-access-manifest.json", blobSha: "063a8a07b5cb872898ad3ccc4a987f633bf3d6d1" },
    { path: "config/route-manifest.json", blobSha: "da297c02825d51d745592be0d4c43e1052d4532b" },
  ],
};
const tightenedRoutes = [
  "POST /api/supplier-profit-check/analyze#1",
  "GET /api/screen-feed/admin/runtime#1",
  "GET /api/screen-feed/admin/audit-queue-health#1",
  "PATCH /api/screen-feed/admin/runtime#1",
  "POST /api/screen-feed/admin/runtime/emergency-stop#1",
  "POST /api/screen-feed/admin/runtime/restore-defaults#1",
  "POST /api/screen-feed/admin/runtime/reset-metrics#1",
  "GET /api/screen-feed/admin/rollout#1",
  "PATCH /api/screen-feed/admin/rollout#1",
  "POST /api/screen-feed/admin/rollout/rollback#1",
  "GET /api/retail/online-orders#1",
  "POST /api/retail/online-orders/:id/decision#1",
  "POST /api/files/upload#1",
  "PATCH /api/files/:id#1",
  "DELETE /api/files/:id#1",
  "GET /api/whatsapp/message-schedules#1",
  "GET /api/whatsapp/message-schedules/history#1",
  "POST /api/whatsapp/message-schedules#1",
  "PUT /api/whatsapp/message-schedules/:id#1",
  "DELETE /api/whatsapp/message-schedules/:id#1",
  "GET /api/container-tracking/:id/progress#1",
  "GET /api/container-tracking/status#1",
  "POST /api/container-tracking/test-connection#1",
  "POST /api/container-tracking/:id/track-now#1",
  "GET /api/container-tracking/:id/events#1",
  "POST /api/container-tracking/bulk-settings#1",
  "GET /api/container-tracking/bulk-progress#1",
  "POST /api/container-tracking/bulk-track-now#1",
  "POST /api/container-tracking/:id/debug-eta#1",
  "PATCH /api/container-tracking/:id/settings#1",
  "POST /api/approvals/:id/approve#1",
  "POST /api/approvals/:id/reject#1",
  "POST /api/approvals/:id/execute#1",
  "POST /api/business-alerts/run-checks#1",
  "POST /api/business-alerts/:id/reopen#1",
  "GET /api/notification-rules#1",
  "PUT /api/notification-rules#1",
  "GET /api/notification-users#1",
];
/** These two rows only list the same roles in another order. */
const reorderedRoutes = ["GET /api/retail/online-orders#1", "POST /api/retail/online-orders/:id/decision#1"];
/** Routes that name the reach they already had: the user's own companies, or the active company's family. */
const ownCompanyRoutes = [
  "GET /api/properties/rental/auto-transfer-config#1",
  "GET /api/erp/rental/auto-transfer-config#1",
  "GET /api/factory/rental/auto-transfer-config#1",
  "GET /api/accounts/supplier/:id/transactions#1",
  "GET /api/inter-company-transfers#1",
  "GET /api/company-accounts/:companyId#1",
  "GET /api/simple-company-transfers#1",
  "GET /api/containers/:id/purchase-orders#1",
  "GET /api/purchase-orders/:id#1",
  "GET /api/accounts/supplier/:id/transactions#2",
  "GET /api/accounts/supplier/:id/transactions#3",
  "GET /api/suppliers/:supplierId/purchase-orders#1",
  "GET /api/suppliers/:supplierId/unified-ledger#1",
  "GET /api/stats/group-net-position#1",
  "GET /api/stats/group-net-position-excel#1",
  "GET /api/reports/item-market-analysis/sale-prices#1",
  "POST /api/reports/item-market-analysis/export-sale-prices#1",
  "GET /api/reports/item-market-analysis#1",
  "GET /api/reports/containers#1",
  "GET /api/accounting/consolidation/companies#1",
  "GET /api/accounting/consolidation/report#1",
  "GET /api/accounting/consolidation/transfers#1",
  "GET /api/dashboard/container-tracking#1",
  "GET /api/admin/repair-balances/scan#1",
  "POST /api/admin/repair-balances/apply#1",
  "POST /api/admin/repair-balances/undo#1",
  "GET /api/reports/net-position-monthly-excel#1",
  "GET /api/git/transfer-wa-settings#1",
  "GET /api/sp/migration/gc-preview#1",
  "GET /api/intercompany-links#1",
  "POST /api/intercompany-links#1",
  "PUT /api/intercompany-links/:id#1",
];
const familyRoutes = [
  "GET /api/supplier-profit-check/po-overrides#1",
  "PUT /api/supplier-profit-check/po-overrides/bulk#1",
  "PUT /api/supplier-profit-check/po-overrides#1",
  "POST /api/containers/sync-all-vouchers#1",
  "PATCH /api/containers/:id/offload#1",
  "PATCH /api/containers/:id/offload#2",
  "GET /api/accounts/all#1",
  "GET /api/accounts/statement/export-excel#1",
  "POST /api/sp/offload#1",
  "POST /api/sp/offload#2",
  "POST /api/sp/offload#3",
  "GET /api/sp/parent-agents#1",
  "POST /api/sp/offload#4",
  "POST /api/sp/offloads/:id/reverse#1",
  "GET /api/sp/reconciliation/offloads#1",
  "GET /api/sp/reconciliation/charges#1",
  "GET /api/sp/reconciliation/full#1",
  "GET /api/sp/reconciliation/full/export.csv#1",
];
/** The rule file the company reach review left behind. */
const companyReachReviewed = {
  base: "fixture",
  sources: [{ path: "config/route-access-manifest.json", blobSha: "3fe4c206c15d434747dce32bf440999af4aec8dd" }],
};
/** Opening a file sent in staff chat: one route, never a connector tool. */
const chatAttachmentReview = {
  base: "fixture",
  enabled: false,
  ids: ["GET /api/chat/attachments/:id#1"],
  sources: [{ path: "config/route-access-manifest.json", blobSha: "70cd6e19a217300a12c427dce48365bf42ecd9f3" }],
};
/** The route for POS PDFs kept in one server's memory: removed, because nothing stored a file there. */
const posTempPdfReview = {
  base: "fixture",
  enabled: false,
  removals: [
    {
      id: "GET /api/pos/temp-pdf/:id#1",
      before: "GET /api/pos/invoice/:voucherId/pdf#1",
      row: {
        id: "GET /api/pos/temp-pdf/:id#1",
        guards: "requireAuth > <anonymous>",
        auth: "session",
        companyScope: "active-company",
        roles: "any",
        permission: ["mod_pos", "exp_pdf"],
      },
    },
  ],
  sources: [
    { path: "config/route-access-manifest.json", blobSha: "b99813c8375b8bcf2faf6660e7a5a753914d53e7" },
    { path: "config/route-manifest.json", blobSha: "a1b51c45bea17cf74271cd4071fc2b6b359d3a02" },
  ],
};
const labelArtworkRow = {
  id: "GET /labels/hmd-:slug.jpg#1",
  guards: "requireAuth > <anonymous>",
  auth: "session",
  companyScope: "active-company",
  roles: "any",
  permission: ["mod_factory"],
};
/** The artwork on bale labels: read from the pinned Factory company, like the label data. */
const labelArtworkReview = {
  base: "fixture",
  enabled: false,
  changes: [
    {
      id: labelArtworkRow.id,
      previous: labelArtworkRow,
      current: { ...labelArtworkRow, companyScope: "pinned-company" },
    },
  ],
  sources: [{ path: "config/route-access-manifest.json", blobSha: "573eadd218404aee7056645f7a4706692189b66a" }],
};
/** Reads today's files, with the route rules as they were before that change. */
const readBeforeArtwork = verifyLabelArtworkCompany(labelArtworkReview, [posTempPdfReview], read).read;
/** Reads those files, with the route manifests as they were before that route was removed. */
const readBeforeRemoval = verifyPosTempPdfRemoval(
  posTempPdfReview,
  [chatAttachmentReview, printSettingsReview],
  readBeforeArtwork
).read;
/** Reads those files, with the route rules as they were before staff chat files could be opened. */
const readBeforeChat = (() => {
  let text;
  return (file) => {
    if (file !== "config/route-access-manifest.json") return readBeforeRemoval(file);
    text ??= verifyChatAttachmentDelta(chatAttachmentReview, companyReachReviewed, readBeforeRemoval).read(file);
    return text;
  };
})();
/** The rows of the company reach review, and the same rows before they named their reach. */
function companyReachReview() {
  const rows = new Map(
    JSON.parse(readBeforeChat("config/route-access-manifest.json")).routes.map((row) => [row.id, row])
  );
  return {
    base: "fixture",
    enabled: false,
    changes: [...ownCompanyRoutes, ...familyRoutes].map((id) => {
      const current = rows.get(id);
      const { crossCompany, ...previous } = current;
      assert.deepEqual(crossCompany, [familyRoutes.includes(id) ? "company-family" : "authorized-companies"], id);
      return { id, previous, current };
    }),
    sources: companyReachReviewed.sources,
  };
}
/** Reads today's files, with the route rules as they were before the reach was named. */
const readBeforeReach = (() => {
  let text;
  return (file) => {
    if (file !== "config/route-access-manifest.json") return read(file);
    text ??= verifyCompanyReach(companyReachReview(), [shopTillReviewed], readBeforeChat).read(file);
    return text;
  };
})();
const rowsBeforeReach = () =>
  new Map(JSON.parse(readBeforeReach("config/route-access-manifest.json")).routes.map((row) => [row.id, row]));
/** The rule file the shop till review left behind. */
const shopTillReviewed = {
  base: "fixture",
  sources: [{ path: "config/route-access-manifest.json", blobSha: "66e92e775cb96ad5e87aa24b02a6e81c618176bc" }],
};
/** The reviewed rule change: today's row, and the same row before its role rule moved in front of the handler. */
function tighteningReview() {
  const rows = rowsBeforeReach();
  return {
    base: "fixture",
    enabled: false,
    changes: tightenedRoutes.map((id) => {
      const current = rows.get(id);
      if (reorderedRoutes.includes(id)) {
        const session = { allow: ["Developer", "Owner", "Admin"] };
        return { id, previous: { ...current, roles: { ...current.roles, session } }, current };
      }
      const guards = current.guards.replace(/^requireAuth > (<anonymous>|requireNonPOS) > /, "requireAuth > ");
      return { id, previous: { ...current, guards, roles: "any" }, current };
    }),
    sources: [{ path: "config/route-access-manifest.json", blobSha: "f2d9ea373e0526d139575d0151c91a5ce943d25f" }],
  };
}
const shopTillRoutes = [
  "GET /api/supplier-profit-check/location-groups#1",
  "GET /api/supplier-profit-check/otw-containers#1",
  "GET /api/supplier-profit-check/proforma/:proformaId/export-supplier#1",
  "POST /api/supplier-profit-check/export-internal#1",
  "GET /api/supplier-profit-check/po-overrides#1",
  "PUT /api/supplier-profit-check/po-overrides/bulk#1",
  "PUT /api/supplier-profit-check/po-overrides#1",
  "POST /api/supplier-profit-check/import-by-codes#1",
  "GET /api/file-folders#1",
  "GET /api/files#1",
  "GET /api/files/:id/download#1",
  "GET /api/files/:id/preview#1",
];
/** Today's rows, and the same rows before shop till users were refused. */
function shopTillReview() {
  const rows = rowsBeforeReach();
  return {
    base: "fixture",
    enabled: false,
    changes: shopTillRoutes.map((id) => {
      const current = rows.get(id);
      const { deny, ...session } = current.roles.session;
      assert.deepEqual(deny, ["POS"]);
      const { session: _refused, ...scopes } = current.roles;
      const roles = Object.keys(session).length > 0 ? { ...scopes, session } : scopes;
      const guards = current.guards.replace("requireNonPOS > ", "");
      return { id, previous: { ...current, guards, roles: Object.keys(roles).length > 0 ? roles : "any" }, current };
    }),
    sources: shopTillReviewed.sources,
  };
}
function check(
  delta,
  reader = read,
  intelligence = intelligenceReview,
  signIn = signInReview,
  account = accountTwoFactorReview,
  printSettings = printSettingsReview,
  tightening = tighteningReview(),
  shopTill = shopTillReview(),
  reach = companyReachReview(),
  chat = chatAttachmentReview,
  removal = posTempPdfReview,
  artwork = labelArtworkReview
) {
  const lock = { erpCommit: "fixture", sources: structuredClone(sources) };
  const reconciliation = {
    sources: structuredClone(sources),
    baselineRegistrations: 2637,
    accessRegistrations: 2651,
    reviewedAdditions: 14,
    reviewedGuardReplacements: 70,
  };
  const evidence = intelligenceReview.sourceChanges.map(({ path }) => [{ path, blobSha: sha }]);
  // Newest first: the company of the label artwork, the removed POS PDF route, staff chat files, company reach, shop till refusals, rules moved in front of handlers, print settings approval, account two-step sign-in, two-step sign-in, then Factory Intelligence, then attendance.
  const older = [account, signIn, intelligence, delta];
  const drawn = verifyLabelArtworkCompany(artwork, [removal], reader);
  const removed = verifyPosTempPdfRemoval(removal, [chat, printSettings], drawn.read);
  const opened = verifyChatAttachmentDelta(chat, reach, removed.read);
  const reached = verifyCompanyReach(reach, [shopTill, tightening, printSettings, ...older], opened.read);
  const refused = verifyShopTillRefusals(shopTill, [tightening, printSettings, ...older], reached.read);
  const tightened = verifyRouteGuardTightening(tightening, [printSettings, ...older], refused.read);
  const printing = verifyPrintSettingsAuthorizationDelta(printSettings, older, tightened.read);
  const accountSecured = verifyAccountTwoFactorDelta(account, [signIn, intelligence, delta], printing.read);
  const signedIn = verifySignInDelta(signIn, [intelligence, delta], accountSecured.read);
  const undone = verifyFactoryIntelligenceDelta(intelligence, delta, signedIn.read);
  verifyAttendanceDelta(lock, reconciliation, delta, undone.read);
  undone.apply({ lock, reconciliation, evidence });
  signedIn.apply(lock, reconciliation);
  accountSecured.apply(lock, reconciliation);
  printing.apply(lock, reconciliation);
  tightened.apply(lock, reconciliation);
  refused.apply(lock, reconciliation);
  reached.apply(lock, reconciliation);
  opened.apply(lock, reconciliation);
  removed.apply(lock, reconciliation);
  drawn.apply(lock, reconciliation);
  return { reconciliation, evidence, lock };
}
test("attendance exclusions preserve the original manifests and reject changed scope", () => {
  const { reconciliation, lock } = check(review);
  assert.equal(reconciliation.accessRegistrations, 2691);
  assert.equal(reconciliation.baselineRegistrations, 2658);
  assert.equal(reconciliation.reviewedGuardReplacements, 118);
  assert.deepEqual(
    new Set(lock.sources.map((entry) => entry.path + entry.blobSha)),
    new Set([labelArtworkReview.sources[0], posTempPdfReview.sources[1]].map((entry) => entry.path + entry.blobSha))
  );
  assert.throws(() => check({ ...review, enabled: true }));
  assert.throws(() => check({ ...review, ids: ids.slice(1) }));
  assert.throws(() => check(review, (file) => read(file).replace("limitAttendancePush", "otherGuard")));
  assert.throws(() => check(review, (file) => read(file).replace("validateRequest", "otherGuard")));
});

test("Factory Intelligence exclusions undo exactly the reviewed routes and page sources", () => {
  const { reconciliation, evidence } = check(review);
  assert.equal(reconciliation.reviewedAdditions, 33);
  assert.deepEqual(
    evidence.flat().map((entry) => entry.blobSha),
    ["b".repeat(40), "c".repeat(40)]
  );
  const [route, ...rest] = intelligenceReview.ids;
  const [page, registry] = intelligenceReview.sourceChanges;
  for (const edit of [
    { enabled: true },
    { base: "other" },
    { ids: rest },
    { ids: ["GET /api/vouchers#1", ...rest] },
    { ids: [...rest, route] },
    { sources: [] },
    { sourceChanges: [page] },
    { sourceChanges: [page, { ...registry, path: "shared/effectivePermissions.ts" }] },
    { sourceChanges: [page, { ...registry, previousBlobSha: "d".repeat(40) }] },
  ])
    assert.throws(() => check(review, read, { ...intelligenceReview, ...edit }), JSON.stringify(edit));
  assert.throws(() => check(review, (file) => read(file).replace("intelligence-suite/settings", "other/settings")));
});

test("two-step sign-in exclusions undo exactly the reviewed auth route changes", () => {
  const changed = (edit) => ({ ...structuredClone(signInReview), ...edit });
  assert.throws(() => check(review, read, changed({ enabled: true })));
  assert.throws(() => check(review, read, changed({ additions: signInReview.additions.slice(1) })));
  assert.throws(() =>
    check(review, read, changed({ additions: [...signInReview.additions.slice(1), "POST /api/x#1"] }))
  );
  assert.throws(() => check(review, read, changed({ guardChanges: signInReview.guardChanges.slice(1) })));
  assert.throws(() => check(review, (file) => read(file).replace("limitPasskeySignIn", "otherGuard")));
  assert.throws(() => check(review, (file) => read(file).replace("limitTwoFactorAttempts", "otherGuard")));
});

test("account two-step sign-in exclusions undo exactly the six reviewed account routes", () => {
  const changed = (edit) => ({ ...structuredClone(accountTwoFactorReview), ...edit });
  const [first, ...rest] = accountTwoFactorReview.additions;
  for (const edit of [
    { enabled: true },
    { base: "other" },
    { additions: rest },
    { additions: [...rest, "GET /api/vouchers#1"] },
    { additions: [...rest, first, first] },
    { guardChanges: [signInReview.guardChanges[0]] },
    { sources: [] },
  ])
    assert.throws(() => check(review, read, intelligenceReview, signInReview, changed(edit)), JSON.stringify(edit));
  assert.throws(() => check(review, (file) => read(file).replace("/api/auth/2fa/recovery-codes", "/api/auth/2fa/x")));
  assert.throws(() =>
    check(review, (file) => read(file).replace("requireAuth > requireFreshPasswordProof > limitTwoFactorAttempts", "x"))
  );
});

test("print settings approval exclusion undoes exactly its one reviewed route", () => {
  for (const edit of [
    { enabled: true },
    { base: "other" },
    { additions: [] },
    { additions: ["GET /api/vouchers#1"] },
    { guardChanges: [signInReview.guardChanges[0]] },
    { sources: [] },
  ])
    assert.throws(
      () =>
        check(review, read, intelligenceReview, signInReview, accountTwoFactorReview, {
          ...structuredClone(printSettingsReview),
          ...edit,
        }),
      JSON.stringify(edit)
    );
  assert.throws(() => check(review, (file) => read(file).replace("/api/factory/print-settings-authorize", "/api/x")));
});

test("a reviewed rule change may only narrow who can use a route", () => {
  const good = tighteningReview();
  const [first, ...rest] = good.changes;
  const reordered = good.changes.findIndex((change) => reorderedRoutes.includes(change.id));
  const widened = structuredClone(good.changes);
  widened[reordered].previous.roles.session.allow.pop();
  const changed = (edit) => ({ changes: [{ ...first, ...edit }, ...rest] });
  for (const edit of [
    { enabled: true },
    { base: "other" },
    { sources: [] },
    { changes: rest },
    { changes: widened },
    { changes: [...rest, rest[0]] },
    changed({ id: "GET /api/vouchers#1" }),
    changed({ current: { ...first.current, roles: "any" } }),
    changed({ current: { ...first.current, auth: "public" } }),
    changed({ current: { ...first.current, companyScope: "none" } }),
    changed({ previous: { ...first.previous, roles: first.current.roles } }),
    changed({ previous: { ...first.previous, permission: ["sales"] } }),
    changed({ previous: { ...first.previous, guards: "<anonymous>" } }),
  ])
    assert.throws(
      () =>
        check(review, read, intelligenceReview, signInReview, accountTwoFactorReview, printSettingsReview, {
          ...good,
          ...edit,
        }),
      JSON.stringify(Object.keys(edit))
    );
  assert.throws(() => check(review, (file) => read(file).replace("requireNonPOS > ", "")));
});

test("the shop till review only adds the POS refusal to its twelve routes", () => {
  const good = shopTillReview();
  const [first, ...rest] = good.changes;
  const changed = (edit) => ({ changes: [{ ...first, ...edit }, ...rest] });
  const { roles } = first.current;
  for (const edit of [
    { enabled: true },
    { base: "other" },
    { sources: [] },
    { changes: rest },
    { changes: [...rest, rest[0]] },
    changed({ id: "GET /api/vouchers#1" }),
    changed({ current: { ...first.current, roles: "any" } }),
    changed({ current: { ...first.current, roles: { session: { ...roles.session, allow: ["Manager"] } } } }),
    changed({ current: { ...first.current, guards: first.previous.guards } }),
    changed({ current: { ...first.current, auth: "public" } }),
    changed({ previous: { ...first.previous, roles } }),
    changed({ previous: { ...first.previous, permission: ["sales"] } }),
  ])
    assert.throws(
      () => verifyShopTillRefusals({ ...good, ...edit }, [tighteningReview()], readBeforeReach),
      JSON.stringify(Object.keys(edit))
    );
  assert.throws(() => verifyShopTillRefusals(good, [], readBeforeReach));
  assert.throws(() => check(review, (file) => read(file).replace('"deny":["POS"]', '"deny":[]')));
});

test("the company reach review only names the reach of its fifty routes", () => {
  const good = companyReachReview();
  const verify = (edit = {}) => verifyCompanyReach({ ...good, ...edit }, [shopTillReviewed], readBeforeChat);
  assert.doesNotThrow(() => verify());
  const [first, ...rest] = good.changes;
  const changed = (edit) => ({ changes: [{ ...first, ...edit }, ...rest] });
  const { current, previous } = first;
  for (const edit of [
    { enabled: true },
    { base: "other" },
    { sources: [] },
    { changes: rest },
    { changes: [...rest, rest[0]] },
    changed({ id: "GET /api/vouchers#1" }),
    changed({ current: { ...current, crossCompany: ["company-family"] } }),
    changed({ current: { ...current, crossCompany: ["authorized-companies", "company-family"] } }),
    changed({ current: { ...current, roles: "any", guards: "<anonymous>" } }),
    changed({ current: { ...current, companyScope: "none" } }),
    changed({ previous: { ...previous, crossCompany: current.crossCompany } }),
    changed({ previous: { ...previous, permission: ["sales"] } }),
    changed({ previous: { ...previous, guards: "<anonymous>" } }),
  ])
    assert.throws(() => verify(edit), JSON.stringify(Object.keys(edit)));
  assert.throws(() =>
    check(review, (file) => read(file).replace('"crossCompany":["company-family"]', '"crossCompany":[]'))
  );
});

test("the staff chat file exclusion undoes exactly its one reviewed route", () => {
  const verify = (edit = {}, reader = readBeforeRemoval) =>
    verifyChatAttachmentDelta({ ...chatAttachmentReview, ...edit }, companyReachReviewed, reader);
  assert.doesNotThrow(() => verify());
  for (const edit of [
    { enabled: true },
    { base: "other" },
    { ids: [] },
    { ids: ["POST /api/chat/upload#1"] },
    { ids: [...chatAttachmentReview.ids, "POST /api/chat/upload#1"] },
    { sources: [] },
    { sources: companyReachReviewed.sources },
  ])
    assert.throws(() => verify(edit), JSON.stringify(edit));
  assert.throws(() => verify({}, (file) => readBeforeRemoval(file).replace("/api/chat/typing", "/api/chat/other")));
});

test("the POS PDF removal puts back exactly its one reviewed route", () => {
  const verify = (edit = {}, earlier = [chatAttachmentReview, printSettingsReview], reader = readBeforeArtwork) =>
    verifyPosTempPdfRemoval({ ...posTempPdfReview, ...edit }, earlier, reader);
  assert.doesNotThrow(() => verify());
  const [removal] = posTempPdfReview.removals;
  const changed = (edit) => ({ removals: [{ ...removal, ...edit }] });
  for (const edit of [
    { enabled: true },
    { base: "other" },
    { removals: [] },
    { removals: [removal, removal] },
    { sources: [] },
    { sources: printSettingsReview.sources },
    changed({ id: "GET /api/vouchers#1" }),
    changed({ before: "GET /api/vouchers#1" }),
    changed({ before: "GET /api/no-such-route#1" }),
    changed({ row: { ...removal.row, permission: "none" } }),
    changed({ row: { ...removal.row, guards: "<anonymous>" } }),
  ])
    assert.throws(() => verify(edit), JSON.stringify(edit));
  assert.throws(() => verify({}, []));
  assert.throws(() => verify({}, [chatAttachmentReview]));
  assert.throws(() => verify({}, undefined, readBeforeRemoval));
});

test("the label artwork review only changes the company of its one route", () => {
  const verify = (edit = {}, earlier = [posTempPdfReview], reader = read) =>
    verifyLabelArtworkCompany({ ...labelArtworkReview, ...edit }, earlier, reader);
  assert.doesNotThrow(() => verify());
  const [change] = labelArtworkReview.changes;
  const { current, previous } = change;
  const changed = (edit) => ({ changes: [{ ...change, ...edit }] });
  for (const edit of [
    { enabled: true },
    { base: "other" },
    { changes: [] },
    { changes: [change, change] },
    { sources: [] },
    { sources: posTempPdfReview.sources },
    changed({ id: "GET /api/vouchers#1" }),
    changed({ current: previous }),
    changed({ current: { ...current, companyScope: "none" } }),
    changed({ current: { ...current, guards: "<anonymous>" } }),
    changed({ previous: { ...previous, companyScope: "none" } }),
    changed({ previous: { ...previous, permission: "none" } }),
  ])
    assert.throws(() => verify(edit), JSON.stringify(edit));
  assert.throws(() => verify({}, []));
  assert.throws(() => verify({}, undefined, readBeforeArtwork));
});
