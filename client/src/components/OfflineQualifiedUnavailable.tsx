export function OfflineQualifiedUnavailable({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 sm:p-4 md:p-6" aria-labelledby="offline-qualified-unavailable-heading">
      <h2 className="text-xl font-semibold" id="offline-qualified-unavailable-heading">
        {heading}
      </h2>
      <p role="status">This page is unavailable offline.</p>
      <p className="max-w-3xl text-sm text-muted-foreground">{children}</p>
    </section>
  );
}
