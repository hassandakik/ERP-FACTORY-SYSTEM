# Individual access — per-person Allow / Deny

**Status:** live. An administrator can switch any module, page, tab, action, sensitive field or export **on or off for one person** in one company, whatever that person's role allows. Nobody's access changes until an administrator saves an override; with no overrides every user keeps exactly the access their role gives them today.

Related: [administrator guide](permissions-control-center-admin-guide.md) · [permissions security](permissions-security.md) · [manifest-driven access layer](manifest-driven-access-consolidation.md).

## What it does

The role permission catalog (`shared/permissionConfig.ts`: `mod_*`, `page_*`, `tab_*`, `act_*`, `fld_*`, `exp_*`) is stored per role in `role_feature_permissions`. Individual access adds one table, `user_feature_overrides`, holding a person's **Allow** (`enabled = true`) or **Deny** (`enabled = false`) for a key in one company. For that person the override **replaces** the role's value:

| Role gives | Override | Result |
|---|---|---|
| anything | none (Role default) | the role's decision, unchanged |
| denied (e.g. Normal User default, or a role-wide restriction) | Allow | allowed |
| allowed | Deny | denied |

ERP sidebar pages follow the same switch: an override on `page_<key>` adds or removes the ERP page `<key>` from the person's page list (`/api/my-erp-pages`), so Allow on *Analytics* also shows Analytics in the menu.

## Hard limits (no override can lift them)

- **Admin and Developer** always have full access. Overrides do not apply and cannot be saved (`409 USER_OVERRIDE_SYSTEM_ROLE`).
- **POS users are unchanged.** Their curated POS access stays exactly as it is. Overrides do not apply and cannot be saved (`409 USER_OVERRIDE_POS_ROLE`); a row written outside the API is ignored.
- **Never granted individually:** Settings (`mod_settings`, `page_settings`), user management (`act_manage_users`), company management (`act_manage_companies`) and remote support (`remote_support_*`). They can still be **denied** (`400 USER_OVERRIDE_NEVER_GRANTED`).
- **View Only and Create Only** cannot be granted actions (`400 USER_OVERRIDE_READ_ONLY_ROLE_ACTION`); their global write guards and the Create Only always-denied keys stay in force.
- **ERP Tester** never gets Settings.
- POS capability keys (`pos_perm_*`) are not part of individual access.
- Company isolation, location and cashbox scopes, closed periods, Factory page-level rules (`factoryPageAllowsRole`) and every route guard still run on top.
- **Nobody can change their own access** (`403 SELF_ACCESS_CHANGE_FORBIDDEN`), and only a company Admin or Developer can change anyone's.

If a person's role later changes, their saved overrides stay stored but only those the new role permits are applied (for example, none while they are POS). The editor marks such rows "not applied".

## Where it is enforced

The server merges overrides into the person's permission map before **every** role permission check (`server/services/security/userFeatureOverrideStore.ts`, `loadUserPermissionMap`):

- the manifest access boundary's permission keys (`server/lib/permissionMiddleware.ts`) — every API route that declares a module, page, tab, action or export key;
- `/api/my-permissions`, which the browser uses for menus, tabs and buttons (rows carry `source: "role" | "user_override"`), and `/api/my-erp-pages`;
- handler-level checks: tickets, Sales Report / item market analysis per company, Cost Center page access, offline stock apply and stock transfer workflow events, LAN location import, Create Only page checks, ticket notification recipients and scheduled WhatsApp stock reports;
- the V2 effective-permission preview's "today" column. V2's own per-person exceptions are retired, so this is the only per-person setting ([details](permissions-v2-effective-engine.md#per-person-exceptions-retired)).

Decisions are read per request from committed data; there is no cache. A saved change applies on the person's next request. Open screens refetch their permissions on focus and every 30 seconds.

## API

| Endpoint | Who | Purpose |
|---|---|---|
| `GET /api/user-feature-overrides/:userId` | company Admin / Developer | Role, eligibility, saved overrides, and for each catalog key what the role gives (`roleAllowed`) and what applies now (`effectiveAllowed`). 404 for a non-member. |
| `PUT /api/user-feature-overrides/:userId` | company Admin / Developer | Replace the person's overrides with `{ overrides: [{ featureKey, enabled }], reason? }`. An empty list resets everyone to the role default. |

The company is always the session's active company. The membership row is locked while overrides are replaced, and one `audit_log` row per change (`table_name = 'user_feature_overrides'`, old and new value, reason) commits in the same transaction.

## Using it

1. Open **Settings → Users & Permissions**, open the person and expand **Individual Access**.
2. Each permission shows **Role** (what the role gives) and **Now** (what applies with your staged changes).
3. Choose **Role default**, **Allow** or **Deny**. Filter by type, search, or show only individual changes.
4. Optionally write a reason (kept in the audit log) and **Save individual access**. **Reset all to role default** clears every override for the person.

## Database

`migrations/0034_user_feature_overrides.sql` is expand-only: it creates `user_feature_overrides` (unique per company, user and key; `user_id` cascades when a user is deleted) and changes no existing row. Rollback is safe at any time: delete a person's overrides from the editor, or redeploy the previous commit (the table is then unused).

## Verification

| Check | Command |
|---|---|
| Policy, precedence, hard limits, row merge, ERP pages, request parsing | `npx vitest run tests/user-access-overrides-policy.test.ts` |
| Real app + PostgreSQL: grant opens the API for that person only, deny closes it, role-wide restriction lifted for one person, sidebar pages, POS/Admin/Developer refused, never-granted keys, self change, non-member 404, non-admin 403, audit | `DATABASE_URL=… npx vitest run tests/user-feature-overrides-http.test.ts` |
| Settings card: Role / Now badges, Allow / Deny staging, exact save payload, discard and reset, POS and system role explanations, own account read-only, Arabic and French | `npx vitest run --config vitest.config.frontend.ts tests/ui/individual-access-card.test.tsx` |
