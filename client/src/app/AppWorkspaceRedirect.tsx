import { Redirect } from "wouter";
import { preservePushNotificationIntent } from "@/lib/pushNotificationIntent";
import { AppLoadingState } from "./AppLoadingState";

/** Keeps the loading cover up while the router moves to the workspace route. */
export function AppWorkspaceRedirect({ to }: { to: string }) {
  return (
    <>
      <AppLoadingState message="Opening workspace" />
      <Redirect replace to={preservePushNotificationIntent(to, window.location.search)} />
    </>
  );
}
