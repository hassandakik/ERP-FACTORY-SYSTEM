import assert from "node:assert/strict";
import {
  readAutomationPolicy,
  findAutomationRule,
  automationPrincipals,
  approvedRecipient,
} from "../../server/services/reportBuilder/automation-grant/automationPolicy.ts";

const actor = "00000000-0000-4000-8000-000000000001";
const template = "00000000-0000-4000-8000-000000000002";
const version = "00000000-0000-4000-8000-000000000003";
const recipient = "00000000-0000-4000-8000-000000000004";
const now = new Date("2026-11-24T12:00:00Z");
const revision = "2026-11-24T11:00:00.000Z";
const rule = {
  principalUserId: actor,
  templateId: template,
  versionId: version,
  sourceCompanyIds: [2, 3],
  expiresAt: "2026-12-24T12:00:00.000Z",
  recipients: [{ recipientId: recipient, chatId: "123456789@c.us", approvedRevision: revision }],
};
const owner = { companyId: 1, sender: { settingsId: 2, instanceId: "1234567890" }, maintenance: true, grants: [rule] };
const config = { version: 1, owners: [owner] };
const selection = {
  companyId: 1,
  principalUserId: actor,
  templateId: template,
  versionId: version,
  sourceCompanyIds: [3, 2],
};
const parse = (input: unknown = config) => readAutomationPolicy(JSON.stringify(input));
const change = (patch: Record<string, unknown>) => ({
  ...config,
  owners: [{ ...owner, grants: [{ ...rule, ...patch }] }],
});

export const cases: [string, () => void][] = [
  [
    "parses explicit version-pinned approvals",
    () => {
      assert.equal(parse().owners.length, 1);
      assert.deepEqual(parse().owners[0].grants[0].sourceCompanyIds, [2, 3]);
    },
  ],
  [
    "defaults empty and rejects malformed or oversized policy",
    () => {
      assert.equal(readAutomationPolicy(undefined).owners.length, 0);
      for (const text of ["{", "null", "[]", " ".repeat(65537)]) assert.throws(() => readAutomationPolicy(text));
    },
  ],
  [
    "rejects unknown fields instead of accepting hidden approvals",
    () => {
      for (const input of [
        { ...config, allowAll: true },
        { ...config, owners: [{ ...owner, apiToken: "not-a-secret" }] },
        change({ wildcard: true }),
      ])
        assert.throws(() => parse(input));
    },
  ],
  [
    "rejects wildcard and duplicate company source scope",
    () => {
      for (const sourceCompanyIds of [[2, 2], [0], [-1], [2.5], ["2"], [2147483648]])
        assert.throws(() => parse(change({ sourceCompanyIds })));
    },
  ],
  [
    "rejects duplicate owners and duplicate version approvals",
    () => {
      assert.throws(() => parse({ ...config, owners: [owner, owner] }));
      assert.throws(() => parse({ ...config, owners: [{ ...owner, grants: [rule, rule] }] }));
    },
  ],
  [
    "rejects invalid principal/template/version IDs and invalid calendar expiry",
    () => {
      for (const patch of [
        { principalUserId: "*" },
        { templateId: "all" },
        { versionId: "latest" },
        { expiresAt: "2026-02-30T12:00:00.000Z" },
      ])
        assert.throws(() => parse(change(patch)));
    },
  ],
  [
    "matches only exact actor owner template version and source set",
    () => {
      const policy = parse();
      assert.ok(findAutomationRule(policy, selection, now));
      for (const patch of [
        { companyId: 2 },
        { principalUserId: recipient },
        { templateId: actor },
        { versionId: template },
        { sourceCompanyIds: [2] },
        { sourceCompanyIds: [2, 3, 4] },
        { sourceCompanyIds: [2, 2, 3] },
      ])
        assert.equal(findAutomationRule(policy, { ...selection, ...patch }, now), null);
    },
  ],
  [
    "expires exactly at the approval boundary",
    () => {
      assert.ok(findAutomationRule(parse(), selection, new Date("2026-12-24T11:59:59.999Z")));
      assert.equal(findAutomationRule(parse(), selection, new Date(rule.expiresAt)), null);
      assert.equal(findAutomationRule(parse(), selection, new Date("invalid")), null);
    },
  ],
  [
    "requires exact recipient identity chat and approved revision",
    () => {
      const approved = parse().owners[0].grants[0];
      assert.equal(approvedRecipient(approved, recipient, "123456789@c.us", revision), true);
      for (const args of [
        [actor, "123456789@c.us", revision],
        [recipient, "987654321@c.us", revision],
        [recipient, "123456789@c.us", "2026-11-24T11:00:01.000Z"],
      ])
        assert.equal(approvedRecipient(approved, args[0], args[1], args[2]), false);
    },
  ],
  [
    "refuses duplicate recipients invalid chats and secret-bearing sender config",
    () => {
      assert.throws(() => parse(change({ recipients: [rule.recipients[0], rule.recipients[0]] })));
      assert.throws(() => parse(change({ recipients: [{ ...rule.recipients[0], chatId: "*" }] })));
      assert.throws(() => parse({ ...config, owners: [{ ...owner, sender: { ...owner.sender, token: "secret" } }] }));
    },
  ],
  [
    "requires explicit sender for any outgoing recipient approval",
    () => {
      assert.throws(() => parse({ ...config, owners: [{ ...owner, sender: null }] }));
      assert.equal(
        parse({ ...config, owners: [{ ...owner, sender: null, grants: [{ ...rule, recipients: [] }] }] }).owners.length,
        1
      );
    },
  ],
  [
    "builds unique bounded principal scopes without expired grants",
    () => {
      const extra = { ...rule, versionId: recipient, sourceCompanyIds: [4] };
      const policy = parse({ ...config, owners: [{ ...owner, grants: [rule, extra] }] });
      assert.deepEqual(automationPrincipals(policy, now), [
        { companyId: 1, principalUserId: actor, sourceCompanyIds: [1, 2, 3, 4] },
      ]);
      assert.deepEqual(automationPrincipals(policy, new Date("2027-01-01T00:00:00Z")), []);
    },
  ],
  [
    "supports static reports without authorizing unrelated source companies",
    () => {
      const policy = parse(change({ sourceCompanyIds: [] }));
      assert.ok(findAutomationRule(policy, { ...selection, sourceCompanyIds: [] }, now));
      assert.equal(findAutomationRule(policy, selection, now), null);
    },
  ],
  [
    "requires unambiguous ISO timestamps for approval revisions",
    () => {
      for (const approvedRevision of [
        "today",
        "2026-11-24T11:00:00Z",
        "2026-11-24T11:00:00.000+00:00",
        "2026-02-30T11:00:00.000Z",
      ])
        assert.throws(() => parse(change({ recipients: [{ ...rule.recipients[0], approvedRevision }] })));
    },
  ],
];
