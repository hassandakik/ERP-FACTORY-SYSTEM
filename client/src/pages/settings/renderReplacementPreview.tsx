// Extracted from ./BulkRenameTab.tsx
/**
 * The name with every match highlighted as its replacement text. `regex` must
 * be a fresh global pattern (buildRegex makes one per call): exec advances its
 * lastIndex.
 */
export function renderReplacementPreview(name: string, regex: RegExp | null, replaceWith: string) {
  if (!regex) return name;
  const parts: (string | React.JSX.Element)[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(name)) !== null) {
    if (match.index > lastIndex) {
      parts.push(name.slice(lastIndex, match.index));
    }
    parts.push(
      <span key={match.index} className="text-success-soft-foreground font-medium">
        {replaceWith}
      </span>
    );
    lastIndex = match.index + match[0].length;
    if (match[0].length === 0) {
      regex.lastIndex++;
    }
  }
  if (lastIndex < name.length) {
    parts.push(name.slice(lastIndex));
  }
  return <>{parts}</>;
}
