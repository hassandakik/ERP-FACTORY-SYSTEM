$ErrorActionPreference = 'Stop'
if ($env:DAKZO_CERT_SHA1 -notmatch '^[a-fA-F0-9]{40}$') { throw 'Set the signing certificate thumbprint' }
foreach ($key in 'DAKZO_PUBLISHER','SM_API_KEY','SM_CLIENT_CERT_FILE_B64','SM_CLIENT_CERT_PASSWORD','SM_KEYPAIR_ALIAS') {
  if (![Environment]::GetEnvironmentVariable($key)) { throw "Missing $key" }
}
function Assert-Signed([string]$file) {
  $signature = Get-AuthenticodeSignature -LiteralPath $file
  if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate -or
      $signature.SignerCertificate.Thumbprint -ne $env:DAKZO_CERT_SHA1 -or
      $signature.SignerCertificate.GetNameInfo('SimpleName',$false) -ne $env:DAKZO_PUBLISHER) {
    throw "The timestamp, signature or publisher is invalid for $file"
  }
}
function Install-Tools {
  $msi = Join-Path $env:RUNNER_TEMP 'smtools.msi'
  Invoke-WebRequest -Uri 'https://one.digicert.com/signingmanager/api-ui/v1/releases/smtools-windows-x64.msi/download' -Headers @{'x-api-key'=$env:SM_API_KEY} -OutFile $msi
  $auth = Get-AuthenticodeSignature -LiteralPath $msi
  if ($auth.Status -ne 'Valid' -or $auth.SignerCertificate.GetNameInfo('SimpleName',$false) -notmatch '^DigiCert,? Inc\.?$') {
    throw 'Untrusted DigiCert installer'
  }
  $result = Start-Process msiexec.exe -ArgumentList @('/i',"`"$msi`"",'/quiet','/norestart') -Wait -PassThru
  if ($result.ExitCode -notin 0,3010) { throw 'Could not install DigiCert tools' }
  $env:PATH += ';C:\Program Files\DigiCert\DigiCert ONE Signing Manager Tools'
  smctl windows certsync --keypair-alias $env:SM_KEYPAIR_ALIAS
  if ($LASTEXITCODE) { throw 'Signing certificate synchronization failed' }
}
$env:SM_CLIENT_CERT_FILE = Join-Path $env:RUNNER_TEMP 'dakzo-client.p12'
$env:DAKZO_SIGN = 'true'
try {
  [IO.File]::WriteAllBytes($env:SM_CLIENT_CERT_FILE,[Convert]::FromBase64String($env:SM_CLIENT_CERT_FILE_B64))
  Remove-Item Env:SM_CLIENT_CERT_FILE_B64
  Install-Tools
  $note = git -C .. show --pretty=format: --name-only HEAD -- 'release-notes/*.json' | Where-Object { $_ } | Select-Object -First 1
  if ($note -and (Test-Path "../$note")) {
    $env:DAKZO_NOTES = (Get-Content "../$note" -Raw | ConvertFrom-Json).changes -join "`n"
  }
  npm run build:installer -- --publish never
  if ($LASTEXITCODE) { throw 'NSIS build failed' }
  Assert-Signed "dist/DAKZO-Update-$env:APP_VERSION.exe"
  Assert-Signed 'dist/win-unpacked/DAKZO ERP + Factory.exe'
  $feed = Get-Content 'dist/win-unpacked/resources/app-update.yml' -Raw
  if ($feed -notmatch 'publisherName:' -or !$feed.Contains($env:DAKZO_PUBLISHER)) { throw 'Missing update publisher' }
  & .\node_modules\.bin\electron-builder.cmd --config setup/builder.js --win portable --x64 --publish never
  if ($LASTEXITCODE) { throw 'Setup build failed' }
  Assert-Signed 'dist-setup/DAKZO-Setup.exe'
  Assert-Signed 'dist-setup/win-unpacked/DAKZO Setup.exe'
  Copy-Item dist-setup/DAKZO-Setup.exe dist/
  $env:APP_VERSION = '0.9.0'
  npm run build:installer -- --publish never --config.directories.output=dist-older
  if ($LASTEXITCODE) { throw 'Update fixture build failed' }
} finally {
  Remove-Item $env:SM_CLIENT_CERT_FILE -Force -ErrorAction SilentlyContinue
  Remove-Item setup/payload.json -Force -ErrorAction SilentlyContinue
}
