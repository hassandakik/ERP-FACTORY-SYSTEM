import type { CommandPaletteProps } from "./CommandPaletteDESCRIPTIONS";
import type { AppMode } from "../lib/factoryApiHelpers";

export function visibleSections(
  isPOS: boolean,
  hasErpAccess: boolean,
  hasFactoryAccess: boolean,
  hasPropertiesAccess: boolean,
  canSeeAdminCommands: boolean
) {
  const showErp = !isPOS && hasErpAccess;
  const showFactory = !isPOS && hasFactoryAccess;
  const showProperties = !isPOS && hasPropertiesAccess;
  // Global admin routes (e.g. /settings, /deleted-items) only work in ERP/Factory shells.
  // In properties-only mode, suppress them since the properties shell redirects away.
  const showAdmin = !isPOS && canSeeAdminCommands && (showErp || showFactory);
  return { showErp, showFactory, showProperties, showAdmin };
}

export function factoryContext(hasFactoryAccess: boolean, isPOS: boolean, user: CommandPaletteProps["user"]) {
  return hasFactoryAccess && !isPOS && user ? { role: user.role ?? undefined } : undefined;
}

export function resolveAccess(user: CommandPaletteProps["user"], appMode: AppMode) {
  const effectiveRole = user?.currentRole ?? user?.role ?? "";
  // FactoryRoutes and PropertiesRoutes guard pages using user.role; their
  // command search must not grant a route based on a different role field.
  const shellRole = appMode === "factory" || appMode === "properties" ? (user?.role ?? "") : effectiveRole;
  return shellRole;
}
