import { isReportChatId } from "../../../../shared/reportBuilder/chatIdentity.ts";
/** Operator-owned approvals, never API input. No credentials are stored here.
 * Each approval pins one principal, template version, exact source-company set,
 * recipient identity/revision and sender instance. Missing policy denies work.
 */
export interface AutomationRecipient {
  recipientId: string;
  chatId: string;
  approvedRevision: string;
}
export interface AutomationRule {
  principalUserId: string;
  templateId: string;
  versionId: string;
  sourceCompanyIds: number[];
  expiresAt: string;
  recipients: AutomationRecipient[];
}
export interface AutomationOwner {
  companyId: number;
  sender: { settingsId: number; instanceId: string } | null;
  maintenance: boolean;
  grants: AutomationRule[];
}
export interface AutomationPolicy {
  version: 1;
  owners: AutomationOwner[];
}
export interface AutomationSelection {
  companyId: number;
  principalUserId: string;
  templateId: string;
  versionId: string;
  sourceCompanyIds: readonly number[];
}
export interface AutomationPrincipal {
  companyId: number;
  principalUserId: string;
  sourceCompanyIds: number[];
}
const invalid = (): never => {
  throw new Error("REPORT_AUTOMATION_POLICY_INVALID");
};
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || Object.keys(row).some((key) => !keys.includes(key))) return invalid();
  return row;
}
function array(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) return invalid();
  return value;
}
function positiveId(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > 2147483647) return invalid();
  return value;
}
function uuid(value: unknown): string {
  if (typeof value !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value))
    return invalid();
  return value;
}
function instant(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return invalid();
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value || value.startsWith("0000")) return invalid();
  return value;
}
function unique<T>(values: readonly T[]): void {
  if (new Set(values).size !== values.length) invalid();
}
function parseRecipient(value: unknown): AutomationRecipient {
  const row = record(value, ["recipientId", "chatId", "approvedRevision"]);
  if (typeof row.chatId !== "string" || !isReportChatId(row.chatId)) return invalid();
  return { recipientId: uuid(row.recipientId), chatId: row.chatId, approvedRevision: instant(row.approvedRevision) };
}
function parseRule(value: unknown): AutomationRule {
  const row = record(value, [
    "principalUserId",
    "templateId",
    "versionId",
    "sourceCompanyIds",
    "expiresAt",
    "recipients",
  ]);
  const sourceCompanyIds = array(row.sourceCompanyIds, 50)
    .map(positiveId)
    .sort((a, b) => a - b);
  unique(sourceCompanyIds);
  const recipients = array(row.recipients, 50).map(parseRecipient);
  unique(recipients.map((r) => r.recipientId));
  unique(recipients.map((r) => r.chatId));
  return {
    principalUserId: uuid(row.principalUserId),
    templateId: uuid(row.templateId),
    versionId: uuid(row.versionId),
    sourceCompanyIds,
    expiresAt: instant(row.expiresAt),
    recipients,
  };
}
function parseOwner(value: unknown): AutomationOwner {
  const row = record(value, ["companyId", "sender", "maintenance", "grants"]);
  if (typeof row.maintenance !== "boolean") return invalid();
  const grants = array(row.grants, 100).map(parseRule);
  unique(grants.map((g) => [g.principalUserId, g.templateId, g.versionId].join(":")));
  let sender: AutomationOwner["sender"] = null;
  if (row.sender !== null) {
    const source = record(row.sender, ["settingsId", "instanceId"]);
    if (typeof source.instanceId !== "string" || !/^[0-9]{5,20}$/.test(source.instanceId)) return invalid();
    sender = { settingsId: positiveId(source.settingsId), instanceId: source.instanceId };
  }
  if (!sender && grants.some((g) => g.recipients.length)) return invalid();
  return { companyId: positiveId(row.companyId), sender, maintenance: row.maintenance, grants };
}
export function readAutomationPolicy(raw?: string): AutomationPolicy {
  if (raw === undefined || raw === "") return { version: 1, owners: [] };
  if (new TextEncoder().encode(raw).byteLength > 65536) return invalid();
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return invalid();
  }
  const root = record(value, ["version", "owners"]);
  if (root.version !== 1) return invalid();
  const owners = array(root.owners, 50).map(parseOwner);
  unique(owners.map((owner) => owner.companyId));
  if (owners.reduce((count, owner) => count + owner.grants.length, 0) > 200) return invalid();
  return { version: 1, owners };
}
export function findAutomationRule(
  policy: AutomationPolicy,
  input: AutomationSelection,
  now = new Date()
): AutomationRule | null {
  if (!Number.isFinite(now.getTime()) || new Set(input.sourceCompanyIds).size !== input.sourceCompanyIds.length)
    return null;
  const sources = [...input.sourceCompanyIds].sort((a, b) => a - b);
  const owner = policy.owners.find((candidate) => candidate.companyId === input.companyId);
  return (
    owner?.grants.find(
      (rule) =>
        rule.principalUserId === input.principalUserId &&
        rule.templateId === input.templateId &&
        rule.versionId === input.versionId &&
        Date.parse(rule.expiresAt) > now.getTime() &&
        rule.sourceCompanyIds.length === sources.length &&
        rule.sourceCompanyIds.every((id, i) => id === sources[i])
    ) ?? null
  );
}
export function approvedRecipient(
  rule: AutomationRule,
  recipientId: string,
  chatId: string,
  revision: string
): boolean {
  return rule.recipients.some(
    (r) => r.recipientId === recipientId && r.chatId === chatId && r.approvedRevision === revision
  );
}
export function automationPrincipals(policy: AutomationPolicy, now = new Date()): AutomationPrincipal[] {
  if (!Number.isFinite(now.getTime())) return [];
  const result: AutomationPrincipal[] = [];
  for (const owner of policy.owners) {
    const groups = new Map<string, Set<number>>();
    for (const rule of owner.grants) {
      if (Date.parse(rule.expiresAt) <= now.getTime()) continue;
      const ids = groups.get(rule.principalUserId) ?? new Set([owner.companyId]);
      for (const id of rule.sourceCompanyIds) ids.add(id);
      groups.set(rule.principalUserId, ids);
    }
    for (const [principalUserId, ids] of groups) {
      result.push({ companyId: owner.companyId, principalUserId, sourceCompanyIds: [...ids].sort((a, b) => a - b) });
    }
  }
  return result.sort((a, b) => a.companyId - b.companyId || a.principalUserId.localeCompare(b.principalUserId));
}
