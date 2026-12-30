/**
 * electron-builder configuration for HMD ERP + FACTORY SYSTEM
 * Microsoft Store MSIX / APPX package
 */

const fs = require("fs");
const path = require("path");

/** The newest migration staged with the server: the database schema this version works with. */
function stagedSchemaVersion() {
  const migrations = path.join(__dirname, "build", "erp-server", "migrations");
  if (!fs.existsSync(migrations)) return undefined;
  const files = fs.readdirSync(migrations).filter((name) => /^\d{4}_.*\.sql$/.test(name));
  return files.sort().at(-1)?.slice(0, -".sql".length);
}

module.exports = {
  appId: "com.hmdinternationalgroup.hmderpfactorysystem",
  productName: "HMD ERP + FACTORY SYSTEM",
  copyright: "Copyright © 2026 Dakzo Systems",

  directories: {
    output: "dist",
    buildResources: "build",
  },

  files: [
    "main.js",
    "mainMenu.js",
    "preload.js",
    "updates.js",
    "offline.html",
    "offline/**/*",
    "frame/**/*",
    "icons/**/*",
    "package.json",
    "!dist/**/*",
    "!scripts/**/*",
  ],

  // Full offline mode: the ERP server, migrations and the PC sync agent, staged
  // for this operating system by `npm run stage:offline` (build/erp-server).
  // Missing folder = a cloud-only build, exactly as before.
  extraResources: fs.existsSync(path.join(__dirname, "build", "erp-server"))
    ? [
        { from: "build/erp-server", to: "erp-server" },
        // electron-builder leaves a copied folder's node_modules out unless it is named itself.
        {
          from: "build/erp-server/node_modules",
          to: "erp-server/node_modules",
          // Type declarations and source maps are for developers only.
          filter: ["**/*", "!**/*.d.ts", "!**/*.d.mts", "!**/*.d.cts", "!**/*.map"],
        },
      ]
    : [],

  mac: {
    target: [{ target: "dmg", arch: ["x64", "arm64"] }],
    category: "public.app-category.business",
  },

  extraMetadata: {
    version: process.env.APP_VERSION || require("./package.json").version,
  },

  win: {
    target: [{ target: "appx", arch: ["x64"] }],
    icon: "icons/icon.ico",

    // Where the installed app looks for updates (desktop/updates.js): one
    // release that always holds the newest installer and latest.yml.
    publish: {
      provider: "generic",
      url: "https://github.com/hassandakik/ERP-FACTORY-SYSTEM/releases/download/desktop-updates/",
      useMultipleRangeRequest: false,
    },
    // The installer is not signed, so an app told to check the publisher would
    // refuse every update. Remove this once builds are signed.
    verifyUpdateCodeSignature: false,
    // Copied into latest.yml; the app installs only what fits the cloud's schema.
    releaseInfo: { vendor: { schemaVersion: stagedSchemaVersion() } },

    // electron-builder 25 moved the signtool settings off the win root and
    // under signtoolOptions. Left at the root they are not merely ignored —
    // schema validation rejects the whole win block.
    signtoolOptions: {
      publisherName: "Hassan Dakik",
      signingHashAlgorithms: ["sha256"],
    },
  },

  appx: {
    identityName: "HassanDakik.HMDERPFACTORYSYSTEM",
    publisher: "CN=3D500DA2-F04D-4D3C-A10F-89F31D7C393E",
    publisherDisplayName: "Hassan Dakik",

    applicationId: "HMDERPFactorySystem",
    displayName: "HMD ERP + FACTORY SYSTEM",
    backgroundColor: "#0f172a",
    showNameOnTiles: true,
    languages: ["en-US"],
    minVersion: "10.0.17763.0",
  },

  nsis: {
    // GitHub changes spaces in file names, which latest.yml would not know.
    artifactName: "HMD-ERP-Setup-${version}.${ext}",
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    installerIcon: "icons/icon.ico",
    uninstallerIcon: "icons/icon.ico",
    installerHeaderIcon: "icons/icon.ico",
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: "HMD ERP + FACTORY SYSTEM",
  },
};
