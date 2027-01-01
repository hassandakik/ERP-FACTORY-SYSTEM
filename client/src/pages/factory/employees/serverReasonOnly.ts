import type { ClientErrorLike } from "@/lib/clientError";

/** The failure message of the employee screens: the server's reason is the title, with nothing under it. */
export function serverReasonOnly(error: ClientErrorLike) {
  return { variant: "destructive" as const, title: error.message ?? "" };
}
