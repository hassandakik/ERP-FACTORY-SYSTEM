import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import releaseHistory from "@/lib/releaseHistory.json";

declare const __DAKZO_RELEASE_BUILD__: { commit: string; builtAt: string };

const build = typeof __DAKZO_RELEASE_BUILD__ === "undefined" ? null : __DAKZO_RELEASE_BUILD__;
const currentVersion = releaseHistory[0].version;

export function ReleaseInformation() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="rounded-sm text-[11px] text-muted-foreground font-mono tracking-wide hover:text-foreground hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="button-release-information"
          aria-label={`Version ${currentVersion}, release history`}
        >
          v{currentVersion}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Dakzo Systems · v{currentVersion}</DialogTitle>
          <DialogDescription>Release history and build information for this installed version.</DialogDescription>
        </DialogHeader>
        <DialogBody className="max-h-[60vh] space-y-4">
          <dl className="space-y-1 rounded-md border p-3 text-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <dt className="text-muted-foreground">Git commit</dt>
              <dd className="font-mono break-all">{build?.commit || "Unavailable"}</dd>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <dt className="text-muted-foreground">Build time (UTC)</dt>
              <dd className="font-mono">{build?.builtAt || "Unavailable"}</dd>
            </div>
          </dl>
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
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
