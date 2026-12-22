# Custom user type — independent route pilot (Phase 1)

This is an opt-in **restriction**, not a role elevation or complete resource authorization. Existing directories without the optional `customRoutePaths` property retain exactly their previous route and data-grant semantics. No migration, role assignment, employee override, or production data repair is included.

## Coverage

- Original page catalog: 94 grouped entries, 212 unique route patterns.
- Supplemental literal route declarations and Retail dispatch cases: 123 more patterns. The repeatable audit is `node scripts/permissions/audit-custom-route-pages.mjs`. The combined selection has 335 URL patterns plus 10 independently selectable Stock, Parties and Inventory tabs.
- ERP, Factory and Properties shells refuse to mount unselected business route content for Normal Users enrolled in the pilot. Existing company, role, module, factory-page and permission gates still apply. ERP navigation visibility respects the additional restrictions; non-ERP navigation still uses existing rules.
- Route aliases and destination URLs are independent. A selected redirect does not implicitly authorize its destination. Unknown routes fail closed except as matched by registered parameter patterns; record authorization remains server-side.
- The verified data-read allowlist remains intentionally limited. Reviewed stock, supplier and customer APIs now additionally require the corresponding hub and tab selection. Unreviewed company-bound reads and business writes are refused by the preexisting strict policy, not newly authorized based on a guessed URL. Financial grants are still required, and selected pages may be unusable until their endpoint dependencies are reviewed.
- Other embedded tabs (including Properties rental sections), full Factory/Properties/retail menu integration, read dependency mapping, all financial masking, and full production qualification remain outstanding. This change does not establish that every page can operate independently.

## HMD AI connector

Reviewed non-tool exclusion: this is an administrative presentation restriction and additional deny-only constraint on already reviewed company master operations. No new connector operation, registered API method/path, native tool, permission activation, or connector access is added. The existing page-action catalog and route registration manifests are unchanged by the pilot; the supplemental UI list must not be used as connector authorization evidence.

## Verification

The focused node tests cover catalog pattern selection, literal/parameter precedence, independent tabs, absent vs empty restrictions, and API restrictions alongside sensitive grants. The isolated HTTP tests cover two assigned test members and an unrelated member, invalid configuration, and shared revocation. The UI route-gate test checks direct navigation and scoped cache keys across a company switch.
