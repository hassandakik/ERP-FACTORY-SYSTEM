/**
 * A fixed set of labels declared outside a component (column names, status
 * names). Each label is read from the catalog when it is shown, so a language
 * change does not leave text from the language the page was opened in.
 */
export function labelSet<Name extends string, Key extends string>(
  keys: Readonly<Record<Name, Key>>,
  text: (key: Key) => string
): Record<Name, string> {
  const labels = {} as Record<Name, string>;
  for (const name of Object.keys(keys) as Name[]) {
    Object.defineProperty(labels, name, { enumerable: true, get: () => text(keys[name]) });
  }
  return labels;
}
