export function groupPageKeysByUser(access: Array<{ userId: string; pageKey: string }>): Map<string, string[]> {
  const accessMap = new Map<string, string[]>();
  access.forEach((entry) => {
    const pages = accessMap.get(entry.userId);
    if (pages) pages.push(entry.pageKey);
    else accessMap.set(entry.userId, [entry.pageKey]);
  });
  return accessMap;
}
