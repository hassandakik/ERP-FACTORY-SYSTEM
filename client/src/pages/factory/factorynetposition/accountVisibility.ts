type Side = "forUs" | "onUs";
type NamedAccount = { id?: number; name: string; code: string };

/** Keep existing saved name keys unless another row on the same side has the same name. */
export function accountsWithVisibilityKeys<T extends NamedAccount>(side: Side, accounts: T[]) {
  const counts = new Map<string, number>();
  for (const { name } of accounts) counts.set(name, (counts.get(name) ?? 0) + 1);

  return accounts.map((account, index) => {
    const { id, name, code } = account;
    let identity = name;
    if (counts.get(name) !== 1) identity = id != null ? `ledger:${id}` : `${code}:${name}:${index}`;
    const key = `${side}:${identity}`;
    return { ...account, key, side };
  });
}
