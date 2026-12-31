/** Item name that opens its Stock Query in a new tab when the viewer may open it. */
export function StockQueryItemName({ href, name }: { href: string | null | undefined; name: string }) {
  if (!href) return <>{name}</>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary underline-offset-4 hover:underline"
    >
      {name}
    </a>
  );
}
