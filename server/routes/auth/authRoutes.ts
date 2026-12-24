import type { Express } from "express";

import { registerActivityOverviewRoutes } from "./activityOverviewRoutes";
import { registerAuthAuditLogRoutes } from "./auditLogRoutes";
import { registerCompanyAccessRoutes } from "./companyAccessRoutes";
import { registerCoreAuthRoutes } from "./coreAuthRoutes";
import { registerTwoFactorAccountRoutes } from "./twoFactorAccountRoutes";
import { registerTwoFactorRoutes } from "./twoFactorRoutes";
import { registerLanguagePreferenceRoutes } from "./languagePreferenceRoutes";
import { registerSessionRoutes } from "./sessionRoutes";
import { registerUserAccessRoutes } from "./userAccessRoutes";
import { registerUserAdministrationRoutes } from "./userAdministrationRoutes";
import { registerExchangeRateRoutes } from "./exchangeRateRoutes";
import { registerUserPresenceRoutes } from "./userPresenceRoutes";
import { registerBootstrapRoutes } from "./bootstrapRoutes";
import { registerClientMetricsRoutes } from "./clientMetricsRoutes";

export function registerAuthRoutes(app: Express) {
  registerCoreAuthRoutes(app);
  registerTwoFactorRoutes(app);
  registerTwoFactorAccountRoutes(app);
  registerSessionRoutes(app);
  registerAuthAuditLogRoutes(app);
  registerActivityOverviewRoutes(app);
  registerUserAdministrationRoutes(app);
  registerUserAccessRoutes(app);
  registerLanguagePreferenceRoutes(app);
  registerCompanyAccessRoutes(app);
  registerUserPresenceRoutes(app);
  registerExchangeRateRoutes(app);
  registerBootstrapRoutes(app);
  registerClientMetricsRoutes(app);
}
