# ERP Warehouse — Windows Desktop App

Electron wrapper around `https://www.hmdinternationalgroup.com` for distribution via the **Microsoft Store** (MSIX/APPX package).

---

## Quick start

```
npm install          # Install Electron + electron-builder
npm run icons        # Generate all icon sizes from the Dakzo Systems app icon
npm run build:unsigned   # Build MSIX for Store upload (no local signing needed)
```

The package is output to `desktop/dist/*.appx`.

---

## Prerequisites

| Tool | Version | Notes |
|------|---------|-------|
| Node.js | 18 or 20 | Must be **Windows** for MSIX builds |
| npm | 9+ | Bundled with Node.js |
| Windows 10/11 | any | `electron-builder` requires Windows to produce APPX |

> **macOS / Linux cannot build MSIX.** Use Windows locally or the GitHub Actions workflow below.

---

## Step-by-step: local build on Windows

```cmd
cd desktop
npm install
node scripts\generate-icons.js
set CSC_IDENTITY_AUTO_DISCOVERY=false
npm run build:unsigned
```

---

## Step-by-step: build via GitHub Actions (recommended)

The workflow at `build-msix` job in `.github/workflows/native-builds.yml` builds on `windows-latest` (on `desktop-v*` tags, or manual dispatch with `only: desktop-release`).

### Trigger option A — push a tag

```bash
git tag desktop-v1.0.0
git push origin desktop-v1.0.0
```

### Trigger option B — manual dispatch

1. Go to **GitHub → Actions → Build Windows Desktop App (MSIX)**
2. Click **Run workflow**
3. Enter the version number (e.g. `1.0.0`)
4. Click **Run workflow**

The workflow uploads the `*.appx` file as a GitHub Actions artifact. Download it from the **Actions → run → Artifacts** section.

---

## Versioning

| What to do | Command |
|------------|---------|
| Bump patch (1.0.0 → 1.0.1) | `npm version patch` in `desktop/` |
| Bump minor (1.0.0 → 1.1.0) | `npm version minor` in `desktop/` |
| Bump major (1.0.0 → 2.0.0) | `npm version major` in `desktop/` |
| Build specific version | `APP_VERSION=1.2.3 npm run build:unsigned` |

Version in `desktop/package.json` is the single source of truth and is embedded in the MSIX package.

---

## Microsoft Store — first-time Partner Center setup

You need to do this **once** before uploading.

### 1. Create a Partner Center account

Go to https://partner.microsoft.com/dashboard and sign in (or create) a Microsoft account. Enroll in the **Windows developer program** (one-time $19 registration fee for individuals).

### 2. Reserve the app name

Dashboard → **Create a new app** → enter **ERP Warehouse** → Reserve product name.

### 3. Get your package identity values

Inside the new app → **Product management** → **Product identity**.

Copy these three values and paste them into `electron-builder.config.js`:

| Partner Center label | Config key | Example |
|----------------------|-----------|---------|
| Package/Identity/Name | `appx.identityName` | `12345DakzoSystems.ERPWarehouse` |
| Package/Properties/Publisher | `appx.publisher` | `CN=Dakzo Systems, O=..., C=US` |
| Package/Properties/PublisherDisplayName | `appx.publisherDisplayName` | `Dakzo Systems` |

### 4. Edit `electron-builder.config.js`

Replace the three `PLACEHOLDER_` values:

```js
appx: {
  identityName:         '12345DakzoSystems.ERPWarehouse',  // from Partner Center
  publisher:            'CN=Dakzo Systems, ...',          // from Partner Center
  publisherDisplayName: 'Dakzo Systems',
  ...
}
```

### 5. Build the MSIX

```cmd
npm run build:unsigned
```

> **No certificate needed.** For Store submission, Partner Center re-signs the package after upload. Local signing is only needed for sideloading/testing outside the Store.

### 6. Upload to Partner Center

1. Dashboard → your **ERP Warehouse** listing → **Start your submission**
2. Fill in: pricing (Free), age rating, privacy policy URL, description, screenshots
3. **Packages** tab → drag-and-drop the `.appx` file from `desktop/dist/`
4. Click **Submit to the Store**

Microsoft reviews the submission (usually 1–3 business days).

---

## Offline copy and the office main PC

The **Offline copy** menu (`offline/`) keeps a copy of the companies you may open
on this PC, saves work there without internet and sends it when the internet is back.

1. **Use this PC offline**, then **Connect this PC…** and sign in. Wait until
   **Status…** says the copy is ready.
2. In an office, do that on one PC only and switch on **This is the office main PC**.
   Windows asks once: allow *Private networks*.
3. On every other PC choose **Use the office main PC…** and type the address and
   code the main PC shows. These PCs do not need a copy of their own.
4. Each person signs in on the main PC's copy once while the internet is up; after
   that they can sign in there without it.

How it works, and what stays online-only:
[runbook](../docs/operations/factory-offline-operations-runbook.md).

---

## Files changed / created

```
desktop/
├── main.js                    — Electron main process; opens hmdinternationalgroup.com
├── preload.js                 — Context bridge (security boundary)
├── offline.html               — Shown when the server is unreachable
├── package.json               — Electron + electron-builder dependencies & build scripts
├── electron-builder.config.js — MSIX/APPX build configuration (edit appx section for Store)
├── scripts/
│   └── generate-icons.js      — Generates all icon sizes from client/public/dakzo-icon-512-v2.png
├── icons/                     — Generated by  npm run icons  (not committed)
│   ├── icon.ico               — Multi-size Windows icon (16–256 px)
│   ├── icon.png               — 256×256 PNG
│   ├── 16x16.png … 256x256.png
│   └── store/                 — Microsoft Store tile assets
│       ├── StoreLogo.png
│       ├── Square44x44Logo.png
│       ├── Square150x150Logo.png
│       ├── Wide310x150Logo.png
│       └── …
└── README.md                  — This file

.github/
└── workflows/
    └── native-builds.yml      — GitHub Actions workflow; its build-msix job produces the MSIX
```

No files in the existing web app (`client/`, `server/`, `shared/`) were changed.

---

## Build script reference

| Script | What it does |
|--------|-------------|
| `npm run start` | Launch the app locally with Electron (requires internet to reach the server) |
| `npm run dev` | Same + opens DevTools |
| `npm run icons` | Re-generate all icon sizes from source logo |
| `npm run build:unsigned` | Build MSIX without local signing — use for Store upload |
| `npm run build:msix` | Build MSIX with local code-signing certificate (sideload/enterprise) |
| `npm run build:installer` | Build the NSIS payload locally for testing |

---

## Security notes

- `nodeIntegration: false` and `contextIsolation: true` are enforced — renderer has no Node.js access.
- Navigation is restricted to `*.hmdinternationalgroup.com`; all other URLs open in the system browser.
- `web-contents-created` handler blocks new windows from navigating to external sites.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `appx` build fails on macOS/Linux | Must run on Windows — use the GitHub Actions workflow |
| `Error: ENOENT icons/icon.ico` | Run `npm run icons` first |
| Partner Center rejects the package | Make sure `identityName` and `publisher` match exactly what Partner Center shows |
| App shows "No Connection" screen | The Electron process reached `offline.html` — check internet and server availability |
| `sharp` install fails | Run `npm install --ignore-scripts` then rebuild: `npx sharp-cli rebuild` |

---

## Offline copy (full offline mode, off by default)

The app can keep a copy of your companies on the PC and open it when the internet
is down. Work saved there is sent to the cloud when the internet is back (a PC with
`"entries": false` in `offline-pc.json` can only view). It is off until someone chooses **Offline copy → Use this
PC offline**, and the menu appears only in a build that includes the staged
server. The `build-msix` job uploads such an installer (`.exe`, signed through DigiCert) next to
the online-only Store package. To build it yourself
(on Windows, copy `dist/` from a Linux or CI build instead of running the first
command: some source file names differ only in upper and lower case):

```
npm run build                # repository root
cd desktop
npm run stage:offline        # on the same operating system as the build
npm run build:all            # Windows, or: npm run build:mac
```

Then use **Offline copy → Connect this PC…** once. **Offline copy → Status…**
shows the last sync and any failure (details in `offline-pc.log`). Details and limits are in
`docs/operations/factory-offline-operations-runbook.md` (Full offline mode).

## DAKZO Windows releases

The Windows download at `/windows/index.html` points to `DAKZO-Setup.exe`.
Run it again at the same version for repair, reinstallation or removal.
Repair and reinstall both replay the verified application package. Neither
requests deletion of user data. The installed updater consumes the smaller
versioned NSIS payload and block map. Keep the existing app ID and update URL.

Configure the GitHub Actions environment **windows-signing** before merging.
Restrict deployments to protected main and trusted desktop-v* release tags.
Use a dedicated DigiCert Software Trust Manager signing identity with KSP
access to only the production key. The signing key stays in the provider's HSM.

| Environment setting | Value |
| --- | --- |
| Secret SM_API_KEY | DigiCert API token |
| Secret SM_CLIENT_CERT_FILE_B64 | Base64 of the client authentication P12 |
| Secret SM_CLIENT_CERT_PASSWORD | Password for that client certificate |
| Variable SM_KEYPAIR_ALIAS | Production signing key alias |
| Variable DAKZO_CERT_SHA1 | Issued signing certificate thumbprint, 40 hex characters without spaces |
| Variable DAKZO_PUBLISHER | Exact certificate subject common name |

The thumbprint selects the certificate. Signatures use SHA-256 and a timestamp.
Update the thumbprint and key alias on renewal and maintain publisher continuity.
Never submit credentials in commits, support tickets or chat.

Run Native Builds with desktop-release and a numeric three-part version for a
non-publishing qualification. Test the downloaded setup on clean Windows and
an existing installation, including both scopes, cancel, offline data, shortcuts,
maintenance and signed updates. A desktop-update run on main publishes after
checks pass. On the first migration from an unsigned app, distribute a separately
verified DAKZO-Setup.exe directly and check its Digital Signatures tab.
The old client cannot retroactively enforce publisher verification.
