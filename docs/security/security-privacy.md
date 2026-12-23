# Security & Privacy

## Authentication
- Session-based authentication using server-side sessions stored in PostgreSQL.
- Sessions end on logout, after 12 hours without activity, or 12 hours after sign-in, whichever comes first. Changing a password signs that user out of every other session.
- Passwords are hashed using bcrypt before storage — plain-text passwords are never saved.

---

## Access Control
- Page-level access is controlled per user by an Admin (Settings → User Access Management).
- Admin users bypass all page restrictions and always have full access.
- POS users are locked to their assigned location and cannot see cost/profit data.
- Factory and ERP modes have independent access control tables.

---

## Data Isolation
- All data (transactions, employees, inventory, accounts) is scoped to a company.
- Users can only access data for companies they belong to.
- Switching companies requires a deliberate action (company selector); there is no accidental cross-company data leakage.

---

## Data in Transit
- In production, serve the app over HTTPS to encrypt all traffic.
- WebSocket connections should also be secured (WSS) in production.
- The app does not transmit data to any third-party services unless explicitly integrated.

---

## Sensitive Fields
- Cost and profit fields are hidden from POS-role users at the API level — not just the UI.
- Employee salary and advance data is only accessible to users with Payroll page access.

---

## Audit Trail
- Login history is recorded per user (timestamp, IP, device).
- Duty confirmation changes on factory containers are logged in an audit table with old/new values, user ID, and notes.
- Deleted vouchers are soft-deleted (not permanently removed), preserving the audit trail.

---

## Backups
- The system uses PostgreSQL — set up regular database backups using your hosting provider's tools or `pg_dump`.
- No automatic backup mechanism is built into the app itself.

---

## What Is Not Collected
- No analytics, telemetry, or usage tracking is sent to any external server.
- No user data is shared with third parties.
- The system does not use cookies beyond what is required for session management.

---

## Known Accepted Risks

### Spreadsheet parsing (former `xlsx` risk — closed)
- The app no longer depends on `xlsx` (SheetJS), whose prototype-pollution and ReDoS advisories had no npm fix. Excel import and export use `exceljs`.
- `npm run audit:security-posture` fails the `deps.noXlsx` check if `xlsx` is added back as a dependency.

### Runtime log privacy
- Authorization and scope-denial logs correlate events with user IDs, roles, companies, routes, and request methods; they do not include usernames or raw client IP addresses.
- Master-password authentication retains the actor and source IP in the database audit trail, but the runtime warning is intentionally identifier-free.
- The last-scanned bale reference is kept in component memory only and is not persisted in browser storage.
- Dependency audits are clean for production and development dependencies. A scoped `esbuild` override keeps only the Drizzle development toolchain on the patched `0.28.x` line.

### Build warnings
- The spreadsheet route is lazy-loaded and Fortune Sheet is isolated into its own vendor chunk for cacheability.
- The remaining PostCSS `from` warning comes from the existing Tailwind/PostCSS plugin chain and does not affect the successful production artifact; it is tracked rather than suppressed by raising the chunk warning limit.
