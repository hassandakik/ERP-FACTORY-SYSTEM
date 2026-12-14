import releaseHistory from "@/lib/releaseHistory.json";

export default function ReleaseHistoryList() {
  return (
    <div className="space-y-3">
      {releaseHistory.map((release) => (
        <section key={release.version} className="space-y-1 border-b pb-3 last:border-b-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">v{release.version}</h3>
            <time dateTime={release.date} className="text-xs text-muted-foreground">
              {release.date}
            </time>
          </div>
          <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
            {release.changes.map((change) => (
              <li key={change}>{change}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
