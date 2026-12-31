// The connector's reviewed route records, oldest first, as its audit folder stores them.
const accessPath = "config/route-access-manifest.json";
const routePath = "config/route-manifest.json";
const historicalBase = "5a48dff5533d58a62ae341d3f5b3c86d89ba3191";
export const artworkAccess = {
  base: historicalBase,
  sources: [{ path: accessPath, blobSha: "573eadd218404aee7056645f7a4706692189b66a" }],
};
export const replayPreview = {
  base: historicalBase,
  enabled: false,
  ids: ["GET /api/intercompany-container-trading/linked-trades/:tradeId/partial-return-replay-preview#1"],
  sources: [{ path: accessPath, blobSha: "60f2743236a9e501ffedc4f01a29b73c70710fe7" }],
};
export const replayApply = {
  base: historicalBase,
  enabled: false,
  ids: ["POST /api/intercompany-container-trading/linked-trades/:tradeId/partial-return-replay-apply#1"],
  sources: [{ path: accessPath, blobSha: "8ae845567d6d744da4b606c468b4fd91f4e69b00" }],
};
export const ownRoleRead = {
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
export const transferConfirmation = {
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
const splitVoucherRoutes = [
  "GET /api/split-voucher-plans#1",
  "POST /api/split-voucher-plans#1",
  "POST /api/split-voucher-plans/cancel#1",
];
export const splitVoucher = {
  base: ownRoleRead.base,
  enabled: false,
  additions: splitVoucherRoutes,
  guardChanges: [],
  sources: [
    { path: routePath, blobSha: "dd1bf6496543a92bce970bc66ef8171f1dce6cb5" },
    { path: accessPath, blobSha: "05af3da50e518d30565118738fad356d01cfc5a7" },
  ],
};
export const beforeTransferSources = [
  { path: "config/route-manifest.json", blobSha: "a1b51c45bea17cf74271cd4071fc2b6b359d3a02" },
  ...ownRoleRead.sources,
];
