# Builds the installer, the DAKZO setup around it and the older version of the
# update test. signed-release.ps1 calls it with a certificate in place;
# DAKZO_UNSIGNED=true builds the same files without one.
$ErrorActionPreference = 'Stop'
$version = $env:APP_VERSION
$note = git -C .. show --pretty=format: --name-only HEAD -- 'release-notes/*.json' | Where-Object { $_ } | Select-Object -First 1
if ($note -and (Test-Path "../$note")) {
    $env:DAKZO_NOTES = (Get-Content "../$note" -Raw | ConvertFrom-Json).changes -join "`n"
}
try {
    npm run build:installer -- --publish never
    if ($LASTEXITCODE) { throw 'NSIS build failed' }
    & .\node_modules\.bin\electron-builder.cmd --config setup/builder.js --win portable --x64 --publish never
    if ($LASTEXITCODE) { throw 'Setup build failed' }
    Copy-Item dist-setup/DAKZO-Setup.exe dist/
    $env:APP_VERSION = '0.9.0'
    npm run build:installer -- --publish never --config.directories.output=dist-older
    if ($LASTEXITCODE) { throw 'Update fixture build failed' }
} finally {
    $env:APP_VERSION = $version
    Remove-Item setup/payload.json -Force -ErrorAction SilentlyContinue
}
