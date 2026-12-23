/** Factory pages of the owner-intelligence features; each is hidden and blocked while its switch is OFF. */
import type { FactoryPageDefinition } from "./factoryAccessRegistry";
import {
  INTELLIGENCE_FEATURES,
  INTELLIGENCE_SETTINGS_PAGE_KEY,
  INTELLIGENCE_SETTINGS_ROUTE,
  OWNER_DASHBOARD_ADMIN_FLAG,
} from "./factoryIntelligence/features";

export const FACTORY_INTELLIGENCE_PAGES: readonly FactoryPageDefinition[] = [
  ...INTELLIGENCE_FEATURES.map((feature): FactoryPageDefinition => {
    const ownerOnly = feature.key === "owner-dashboard";
    return {
      key: feature.pageKey,
      label: feature.label,
      group: "Intelligence",
      route: feature.route,
      sidebar: true,
      landing: false,
      featureFlag: feature.flag,
      // Never assignable: the owner dashboard follows the role. The others are granted per user.
      ...(ownerOnly
        ? { settingsVisible: false, accessLevel: "owner" as const, adminFeatureFlag: OWNER_DASHBOARD_ADMIN_FLAG }
        : { explicitGrantOnly: true }),
    };
  }),
  {
    key: INTELLIGENCE_SETTINGS_PAGE_KEY,
    label: "Factory Intelligence Settings",
    group: "Intelligence",
    route: INTELLIGENCE_SETTINGS_ROUTE,
    sidebar: true,
    settingsVisible: false,
    accessLevel: "owner",
  },
];
