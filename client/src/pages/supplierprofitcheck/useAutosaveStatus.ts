import { useEffect, useState } from "react";

type AutosaveStatus = "idle" | "saving" | "saved" | "error";

/** The autosave message. A result clears itself, unless a new save starts or the page is left first. */
export function useAutosaveStatus() {
  const [status, setStatus] = useState<AutosaveStatus>("idle");
  useEffect(() => {
    if (status !== "saved" && status !== "error") return;
    const timer = setTimeout(() => setStatus("idle"), status === "saved" ? 2500 : 3000);
    return () => clearTimeout(timer);
  }, [status]);
  return [status, setStatus] as const;
}
