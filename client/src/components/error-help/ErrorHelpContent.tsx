/** Loads the help panel when it is first opened, so pages do not carry its text. */
import { useEffect, useState, type ComponentType } from "react";
import type { RecentApiError } from "@/lib/error-help/recentApiErrors";

interface ErrorHelpContentProps {
  text: string;
  error: RecentApiError | undefined;
  shownAt: number;
}

export function ErrorHelpContent(props: ErrorHelpContentProps) {
  const [Panel, setPanel] = useState<ComponentType<ErrorHelpContentProps> | null>(null);
  useEffect(() => {
    let open = true;
    import("./ErrorHelpPanel")
      .then((module) => open && setPanel(() => module.ErrorHelpPanel))
      // Offline without the panel's file: the reason below stays on screen.
      .catch(() => undefined);
    return () => {
      open = false;
    };
  }, []);
  if (Panel) return <Panel {...props} />;
  return <p className="wrap-break-word text-sm">{props.error?.message || props.text}</p>;
}
