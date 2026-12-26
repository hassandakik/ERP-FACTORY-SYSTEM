import { useEffect, useState } from "react";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { applicationEnglishTranslations } from "@/i18n/applicationTranslations";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { panelsCatalog } from "@/i18n/catalog/panels";

interface EdgeStatus {
  mode: "lan" | "cloud";
  siteId: string | null;
  writeMode: "read-only" | "lan-primary" | "cloud" | "fenced";
  cloudReplication: string;
}

function parseLanEdgeStatus(body: unknown): EdgeStatus | null {
  if (
    body &&
    typeof body === "object" &&
    "mode" in body &&
    body.mode === "lan" &&
    "siteId" in body &&
    typeof body.siteId === "string" &&
    "writeMode" in body &&
    (body.writeMode === "read-only" || body.writeMode === "lan-primary")
  ) {
    return body as EdgeStatus;
  }
  return null;
}

// Whether this page was served by a LAN edge or the cloud is fixed for the life
// of the page, so the status is read once per page load, not on every remount
// (company switches remount the shell).
let lanEdgeStatus: Promise<EdgeStatus | null> | null = null;

function loadLanEdgeStatus(): Promise<EdgeStatus | null> {
  lanEdgeStatus ??= fetch("/api/edge/status", { credentials: "include", cache: "no-store" })
    .then(async (res) => {
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return null;
      return parseLanEdgeStatus(await res.json());
    })
    .catch(() => {
      // Before Phase 4, this badge is informational; never redirect to cloud.
      // A failed read may be retried by the next mount.
      lanEdgeStatus = null;
      return null;
    });
  return lanEdgeStatus;
}

/**
 * Visible origin identity. Deliberately no cloud/LAN auto-switch:
 * switching an accounting write to a different database is never safe.
 */
export function FactoryLanOriginBadge() {
  const { t: mt } = useModuleTranslation(panelsCatalog);
  const [status, setStatus] = useState<EdgeStatus | null>(null);
  const language = useOptionalApplicationLanguage();
  const t = language?.t ?? ((key: keyof typeof applicationEnglishTranslations) => applicationEnglishTranslations[key]);

  useEffect(() => {
    let active = true;
    void loadLanEdgeStatus().then((next) => {
      if (active) setStatus(next);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!status || !status.siteId) return null;

  return (
    <div
      role="status"
      data-testid="factory-lan-origin-badge"
      className="pointer-events-none fixed bottom-3 end-3 z-50 max-w-[min(90vw,19rem)] rounded-md border border-warning-soft-border bg-background/95 px-3 py-2 text-xs text-foreground shadow-md"
    >
      <strong>{t("edge.lanServer")}</strong>
      <span className="ms-1">· {status.writeMode === "read-only" ? t("edge.readOnly") : t("edge.lanPrimary")}</span>
      <p className="text-muted-foreground">{t("edge.replicationNotConfigured")}</p>
      <p className="font-mono text-muted-foreground">{status.siteId?.slice(0, 8) ?? mt("panels.unknown")}</p>
    </div>
  );
}
