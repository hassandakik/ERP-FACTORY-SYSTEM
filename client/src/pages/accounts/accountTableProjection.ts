import { defined } from "@shared/defined";
import type { Account } from "./accountTypes";
import type { AccountDisplayLayout, AccountDisplayNode } from "./DisplayAccountGroupsHelpers";
import { sumAccountGroupDisplayUsd } from "./accountGroupDisplayUsd";

function addMember<K, T>(groups: Map<K, T[]>, key: K, member: T) {
  const members = groups.get(key);
  if (members) members.push(member);
  else groups.set(key, [member]);
}

export const layoutKey = (a: Account): string | null =>
  a.type === "displayGroup"
    ? a.id.slice("display:".length)
    : a.type === "ledger" && a.accountId > 0
      ? `ledger:${a.accountId}`
      : null;

function indexGroupMembers(nodes: AccountDisplayNode[]) {
  const membersByGroup = new Map<string, AccountDisplayNode[]>();
  for (const node of nodes) {
    if (node.type === "ledger" && node.parentKey) addMember(membersByGroup, node.parentKey, node);
  }
  return membersByGroup;
}

function displayGroupRows(node: AccountDisplayNode, virtualId: number, members: Account[]): Account[] {
  const signedTotal = sumAccountGroupDisplayUsd(members);
  const group: Account = {
    id: `display:${node.key}`,
    accountId: virtualId,
    type: "displayGroup",
    code: "",
    name: node.name || "Group",
    balance: signedTotal,
    balanceSide: signedTotal < 0 ? "Cr" : "Dr",
    active: true,
    subType: "Group",
  };
  return [group, ...members.map((account) => ({ ...account, displayParentId: virtualId }))];
}

export function orderAccountsForDisplay(filteredAccounts: Account[], displayLayout?: AccountDisplayLayout) {
  if (!displayLayout?.nodes?.length) return filteredAccounts;
  const groups = displayLayout.nodes.filter((n) => n.type === "group");
  const membersByGroup = indexGroupMembers(displayLayout.nodes);
  const legacyGroupKeys = new Set(groups.map((n) => n.key));
  const groupIdByKey = new Map(groups.map((n, i) => [n.key, -(i + 1)]));
  const accountByKey = new Map(
    filteredAccounts.filter((a) => a.type === "ledger").map((a) => [`ledger:${a.accountId}`, a])
  );
  const groupedLedger = new Set<string>();
  const result: Account[] = [];
  const rootNodes = [...displayLayout.nodes.filter((n) => !n.parentKey)].sort((a, b) => a.order - b.order);
  for (const node of rootNodes) {
    if (node.type === "group") {
      const virtualId = defined(groupIdByKey.get(node.key), "display group id");
      const members = (membersByGroup.get(node.key) ?? [])
        .sort((a, b) => a.order - b.order)
        .map((n) => accountByKey.get(n.key))
        .filter((a): a is Account => !!a);
      for (const member of members) groupedLedger.add(`ledger:${member.accountId}`);
      result.push(...displayGroupRows(node, virtualId, members));
    } else {
      const account = accountByKey.get(node.key);
      if (account && !groupedLedger.has(node.key)) result.push(account);
    }
  }
  const used = new Set(result.filter((a) => a.type !== "displayGroup").map((a) => a.id));
  // Untracked accounts and all non-ledger types retain their existing list order.
  result.push(
    ...filteredAccounts.filter(
      (a) =>
        !used.has(a.id) &&
        !(a.subType === "Group" && legacyGroupKeys.has(`group:legacy-${a.accountId}`) && Math.abs(a.balance) < 0.001)
    )
  );
  return result;
}

export function partitionAccountRows(accounts: Account[]) {
  const ids = new Set(accounts.map((account) => account.accountId));
  const parents: Account[] = [];
  const childMap = new Map<number, Account[]>();
  for (const account of accounts) {
    const parentId = account.displayParentId ?? account.parentId;
    if (parentId && ids.has(parentId)) addMember(childMap, parentId, account);
    else parents.push(account);
  }
  return { parents, childMap };
}

type MoveTargets = { previousKey: string | null; nextKey: string | null };

export function indexMoveTargets(parents: Account[], childMap: Map<number, Account[]>) {
  const targets = new Map<Account, MoveTargets>();
  for (const siblings of [parents, ...childMap.values()]) {
    const lastByType = new Map<string, { key: string; target: MoveTargets }>();
    for (const account of siblings) {
      const key = layoutKey(account);
      if (!key) continue;
      const previous = lastByType.get(account.type);
      const target: MoveTargets = { previousKey: previous?.key ?? null, nextKey: null };
      if (previous) previous.target.nextKey = key;
      lastByType.set(account.type, { key, target });
      targets.set(account, target);
    }
  }
  return targets;
}
