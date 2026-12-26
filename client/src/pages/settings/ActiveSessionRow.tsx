// Extracted from ./ActiveSessionsTab.tsx: one signed-in session with its device, location and revoke button.
import { CodeLabel } from "@/components/CodeLabel";
import { formatDatePattern } from "@/lib/format/dates";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Monitor, Smartphone, Globe, LogOut, MapPin, Clock } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSessionsCatalog, settingsSessionsText } from "@/i18n/catalog/settings-sessions";

export interface ActiveSession {
  sid: string;
  isCurrent: boolean;
  userId: string;
  username: string;
  role: string;
  expires: string;
  userAgent: string | null;
  ip: string | null;
  loginAt: string | null;
  city: string | null;
  country: string | null;
}

function getDeviceIcon(ua: string | null) {
  if (!ua) return Globe;
  const lower = ua.toLowerCase();
  if (lower.includes("mobile") || lower.includes("android") || lower.includes("iphone")) return Smartphone;
  return Monitor;
}

/** Browser names by user-agent marker; the first match wins. */
const BROWSER_RULES: Array<[(ua: string) => boolean, string]> = [
  [(ua) => ua.includes("Edg/") || ua.includes("Edge/"), "Edge"],
  // Opera also names Chrome, so it is checked first.
  [(ua) => ua.includes("OPR/") || ua.includes("Opera/"), "Opera"],
  [(ua) => ua.includes("Chrome/") && !ua.includes("Chromium"), "Chrome"],
  [(ua) => ua.includes("Firefox/"), "Firefox"],
  [(ua) => ua.includes("Safari/") && !ua.includes("Chrome"), "Safari"],
];

function parseBrowser(ua: string | null) {
  if (!ua) return settingsSessionsText("settings-sessions.unknownBrowser");
  return BROWSER_RULES.find(([matches]) => matches(ua))?.[1] ?? ua.slice(0, 40);
}

function parseOS(ua: string | null) {
  if (!ua) return null;
  // iPhones and iPads also say "like Mac OS X".
  if (ua.includes("iPhone") || ua.includes("iPad")) return "iOS";
  if (ua.includes("Windows NT")) return "Windows";
  if (ua.includes("Mac OS X")) return "macOS";
  if (ua.includes("Linux") && !ua.includes("Android")) return "Linux";
  if (ua.includes("Android")) return "Android";
  return null;
}

function SessionDetails({ session }: { session: ActiveSession }) {
  const { t, tNode } = useModuleTranslation(settingsSessionsCatalog);
  const browser = parseBrowser(session.userAgent);
  const os = parseOS(session.userAgent);
  const expiresIn = session.expires ? formatDistanceToNow(new Date(session.expires), { addSuffix: true }) : "unknown";
  const loginAtFormatted = session.loginAt
    ? formatDatePattern(new Date(session.loginAt), "MMM d, yyyy 'at' h:mm a")
    : null;

  const location = [session.city, session.country].filter(Boolean).join(", ");

  return (
    <div className="min-w-0 space-y-0.5">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-sm font-medium">
          {browser}
          {os ? ` ${t("settings-sessions.on", { os: String(os) })}` : ""}
        </span>
        {session.isCurrent && (
          <Badge variant="secondary" data-testid="badge-current-session">
            {t("settings-sessions.thisDevice")}
          </Badge>
        )}
        {session.role && (
          <Badge variant="outline" className="text-xs capitalize">
            <CodeLabel code={session.role} />
          </Badge>
        )}
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        {session.ip && <span className="text-xs text-muted-foreground font-mono">{session.ip}</span>}
        {location && (
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <MapPin className="h-3 w-3" />
            {location}
          </span>
        )}
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        {loginAtFormatted && (
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {tNode("settings-sessions.signedIn", { loginAtFormatted })}
          </span>
        )}
        <span className="text-xs text-muted-foreground">{tNode("settings-sessions.expires", { expiresIn })}</span>
      </div>
    </div>
  );
}

export function SessionRow({
  session,
  onRevoke,
  isRevoking,
}: {
  session: ActiveSession;
  onRevoke: () => void;
  isRevoking: boolean;
}) {
  const { t } = useModuleTranslation(settingsSessionsCatalog);
  const DeviceIcon = getDeviceIcon(session.userAgent);

  return (
    <Card data-testid={`session-row-${session.sid.slice(0, 8)}`}>
      <CardContent className="py-3 px-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center shrink-0">
            <DeviceIcon className="h-5 w-5 text-muted-foreground" />
          </div>
          <SessionDetails session={session} />
        </div>
        {!session.isCurrent && (
          <Button
            variant="outline"
            size="default"
            onClick={onRevoke}
            disabled={isRevoking}
            data-testid={`button-revoke-${session.sid.slice(0, 8)}`}
          >
            <LogOut className="h-4 w-4 me-2" />
            {t("settings-sessions.revoke")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
