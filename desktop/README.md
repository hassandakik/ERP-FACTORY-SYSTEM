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

The app (`offline/`) keeps a copy of the companies you may open on this PC, saves
work there without internet and sends it when the internet is back. It does all of
this by itself; the bar at the top of the window (`frame/`) says how far it is.

1. Sign in to the ERP as usual. The first copy downloads in the background and then
   updates every minute. Without internet the window opens the copy, and it goes
   back to the cloud when the internet returns.
2. In an office, choose one main PC and switch on **This is the office main PC** (menu →
   **Office and offline**).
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
├── frame/                     — The window: its top bar, with the ERP page below it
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

## Offline copy (full offline mode)

The app can keep a copy of your companies on the PC and open it when the internet
is down. Work saved there is sent to the cloud when the internet is back (a PC with
`"entries": false` in `offline-pc.json` can only view; `"offlineCopy": false` keeps no
copy). It is part of every build that includes the staged
server. The `build-msix` job uploads such an installer (`.exe`, signed with the internal DAKZO identity once that is turned on) next to
the online-only Store package. To build it yourself
(on Windows, copy `dist/` from a Linux or CI build instead of running the first
command: some source file names differ only in upper and lower case):

```
npm run build                # repository root
cd desktop
npm run stage:offline        # on the same operating system as the build
npm run build:all            # Windows, or: npm run build:mac
```

Then sign in as usual. Clicking the status in the top bar
shows the last sync and any failure (details in `offline-pc.log`). Details and limits are in
`docs/operations/factory-offline-operations-runbook.md` (Full offline mode).

## DAKZO Windows releases

The Windows download at `/windows/index.html` points to `DAKZO-Setup.exe`.
Run it again at the same version for repair, reinstallation or removal.
Repair and reinstall both replay the verified application package. Neither
requests deletion of user data. The installed updater consumes the smaller
versioned NSIS payload and block map. Keep the existing app ID and update URL.

### Releases without a certificate (now) and with one

Main builds the DAKZO setup and its updates without a certificate. Nothing has to
be installed on a PC first. Windows can warn about an unknown publisher: **More
info → Run anyway**. The app checks the hash of an update, not who made it.

To sign releases later, finish the steps below, enroll **every** PC, and only then
set the variable `DAKZO_SIGNED_RELEASES` to `true` in the **windows-signing**
environment. A PC without the certificate stops updating at the first signed
version. A PC that has a signed version refuses unsigned ones, so do not turn
signing off again.

### Owner setup before the first signed release

These steps are for internally managed Windows PCs. Windows does not recognize
this certificate on other PCs. SmartScreen and administrator prompts can still
appear. Leave Windows security settings enabled.

1. In GitHub Settings → Environments create **windows-signing**. Under Deployment
   branches and tags choose **Selected branches and tags**, add just the branch
   `main` and no tags. Protect main and review workflow changes. Anyone who can
   modify trusted release code can potentially use the signing key.
2. On a private admin PC use PowerShell 7 and the GitHub CLI. From the reviewed
   repository checkout run the commands below. The scripts never need your
   password in a command argument. They use your GitHub account's environment
   secret and variable permissions.

```powershell
gh auth login
./desktop/signing/create-identity.ps1
./desktop/signing/configure-github.ps1
```

3. Keep the encrypted `$HOME/DAKZO-Signing/PRIVATE.pfx` offline and back up the
   password separately. Do not commit either. Record the printed SHA-256
   fingerprint separately from the PC folder. To retry upload run only
   `configure-github.ps1`. It rewraps the same key under a new random password,
   sets environment secrets `DAKZO_PFX_BASE64` and `DAKZO_PFX_PASSWORD`, and sets
   the public variable `DAKZO_CERT_SHA256`. Never create a key per release.
4. Enroll managed PCs before enabling the signed feed. For qualification,
   run Native Builds → desktop-release from main with a numeric three-part
   version. Test fresh installs, upgrades and removal with offline data on a
   Windows test PC. A desktop-update dispatch or a matching main push publishes
   automatically after checks. Store builds keep Microsoft's separate signing.

### One-time PC enrollment

Copy only the **PC** folder from the owner through a trusted channel. It contains
`DAKZO.cer`, `identity.ps1` and `enroll-pc.ps1`. Check that the scripts are the
reviewed copies. Obtain the 64-character fingerprint separately from the owner.
Place the first signed `DAKZO-Setup.exe` in that folder if available.

In an administrator PowerShell window opened in the PC folder, run

```powershell
./enroll-pc.ps1 -Fingerprint (Read-Host 'Owner SHA-256')
```

The script checks the fingerprint, identity, validity and code-signing-only
extensions. It trusts this public certificate for all users in Local Machine
Trusted Root Certification Authorities and Trusted Publishers. This is a
machine-wide trust decision for software signed with this key. If setup is
present, the script checks its signature and timestamp. If setup was absent,
rerun with setup present before first launch. Stop on any error.

Close the elevated window and open the verified setup normally. Existing
unsigned installations cannot authenticate the first transition. Use the
verified setup directly. Later installs check the pinned certificate automatically.
The setup, application, update and uninstaller use the same certificate.
A failed signing or verification step blocks publication.

### Renewal and removal

The certificate lasts five years. Monitor its expiry and plan a supervised
replacement before expiry, or immediately if the key is compromised. Pause
publishing, rotate the GitHub secrets and pin, enroll each PC with the new public
certificate, and install the independently verified replacement setup manually.
The old client intentionally rejects a new key. From the old PC folder remove
the old trust, including after expiry, with

```powershell
./enroll-pc.ps1 -Remove -Fingerprint (Read-Host 'Old owner SHA-256')
```

The removal command targets only the matching certificate. Application
uninstallation does not change machine trust.
