import assert from "node:assert/strict";
import test from "node:test";
import { checkConnectorContract, reconcileRoutes } from "../scripts/lib/hmd-connector-contract.mjs";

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
