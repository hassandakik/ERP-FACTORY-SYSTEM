/**
 * Full offline mode: which mode the ERP server runs in on a PC's local copy.
 * Only the desktop app sets OFFLINE_PC_LOCAL_MODE; the cloud never does.
 * Kept free of imports so any module can ask without import cycles.
 */
export type PcLocalMode = "read-only" | "entry" | null;

export function pcLocalMode(env: NodeJS.ProcessEnv = process.env): PcLocalMode {
  const mode = env.OFFLINE_PC_LOCAL_MODE;
  return mode === "read-only" || mode === "entry" ? mode : null;
}

/**
 * The desktop app starts this server over an IPC channel. If the app crashes or
 * is ended in Task Manager, the channel closes: end too, or this server would
 * keep the port the next start needs.
 */
export function endWithDesktopApp(
  env: NodeJS.ProcessEnv = process.env,
  parent: { once(event: "disconnect", listener: () => void): unknown; exit(code: number): unknown } = process
): void {
  if (pcLocalMode(env)) parent.once("disconnect", () => parent.exit(0));
}
