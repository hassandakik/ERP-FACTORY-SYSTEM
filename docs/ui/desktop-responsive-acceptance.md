# Desktop responsive acceptance (phases 5–6)

Do not merge or deploy based on fixture tests alone. The PR Desktop Responsive Audit
uses an isolated database, a Developer account, and a separate POS account.
The route registry is enumerated at runtime; parameterized routes without seeded
records and redirects remain explicitly unverified. Inspect the per-route JSON
and screenshots from every matrix leg rather than equating a shell with a rendered route.

The three CI profiles cover all discovered static pages at effective desktop widths
of 2560, 1536, and 911 CSS pixels. They are Linux Chrome approximations, not Windows
10 DPI or Edge results. All nine profiles can be selected with ERP_DUO_VIEWPORTS.

## Native Windows 10 acceptance

Use a disposable local clone of the feature branch, test database and fixture
accounts, not the production ERP or its database. Build the local server using
the same preparation steps as the Desktop Responsive Audit job of the Domain Contracts workflow.
Set the existing fixture environment (including ERP_DUO_CREATE_FIXTURES=1,
ERP_SMOKE_REQUIRE_AUTHENTICATED=1 and ERP_DUO_LANGUAGES=en).

For each installed Chrome and Edge browser, at actual Windows display scaling
100%, 125%, and 150%, reset browser page zoom to 100%. Run from PowerShell:

```powershell
$env:ERP_DESKTOP_AUDIT = "windows10-native"
$env:ERP_NATIVE_BROWSER = "edge"
$env:ERP_NATIVE_EXECUTABLE = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$env:ERP_NATIVE_LABEL = "Windows 10, 1920x1080, display 125%, zoom 100%"
$env:ERP_DUO_OUTPUT_DIR = "artifacts/desktop-audit/native-edge-125"
node scripts/verify-iphone-duo-browser.mjs
```

Use the installed Chrome executable for Chrome and update the label/output directory
for every run. Run again for the POS fixture with ERP_DUO_ROLE=POS and
ERP_SMOKE_USERNAME set to the separate POS fixture username. The runner checks the
actual OS caption and browser identity, launches headed without viewport/DPR
override, and records measured DPR and screen/outer/inner dimensions. Operator labels
are not independent proof of Windows display scale or browser zoom.

Manually check the same local branch at 80%, 100%, 125% and 150% browser zoom
in Edge and Chrome, including short maximized and restored windows. Inspect:

- Transfer Order: expand/restore matrix, vary sidebar width, verify all columns and actions.
- ERP/Factory stock query and inventory, daybook and account statements: scroll to
  last row and column, verify header and action access.
- Retail POS and stock count, Properties rentals and accounting: no clipped widgets.
- Wide dialogs and short-window confirmation dialogs: all buttons reachable;
  no duplicate vertical scrolling traps.
- Unresolved parameterized detail routes with valid fixture IDs, and any redirected
  routes that must be tested via their actual destination.

Record Windows version/build, browser version, system scale, browser zoom, monitor
resolution, measured viewport, exact route and pass/fail. Do not mark native
acceptance complete without evidence from a Windows 10 host and both real browsers.
