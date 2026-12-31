using namespace System.Security.Cryptography.X509Certificates
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/../signing/identity.ps1"
if ($env:GITHUB_REF -ne 'refs/heads/main' -or $env:RUNNER_OS -ne 'Windows' -or $env:DAKZO_RUNNER -ne 'github-hosted') {
    throw 'Release keys are restricted to ephemeral GitHub Windows runners on main.'
}
foreach ($key in 'DAKZO_CERT_SHA256','DAKZO_PFX_BASE64','DAKZO_PFX_PASSWORD') {
    if (![Environment]::GetEnvironmentVariable($key)) { throw "Missing $key in windows-signing" }
}
function Assert-Signed([string]$file) {
    Assert-DakzoSignature $file $env:DAKZO_CERT_SHA256
}
$cert = [X509Certificate2]::new([Convert]::FromBase64String($env:DAKZO_PFX_BASE64),
    $env:DAKZO_PFX_PASSWORD, [X509KeyStorageFlags]::UserKeySet -bor [X509KeyStorageFlags]::PersistKeySet)
Remove-Item Env:DAKZO_PFX_BASE64,Env:DAKZO_PFX_PASSWORD
$my = [X509Store]::new('My',[StoreLocation]::CurrentUser)
$privatePath = "Cert:\CurrentUser\My\$($cert.Thumbprint)"
try {
    Assert-DakzoIdentity $cert $env:DAKZO_CERT_SHA256
    if (!$cert.HasPrivateKey -or (Test-Path $privatePath)) { throw 'Missing key or conflicting signing identity' }
    if ($cert.NotAfter -lt (Get-Date).AddDays(90)) { Write-Warning 'Plan DAKZO signing key rotation before expiry.' }
    $my.Open([OpenFlags]::ReadWrite)
    $my.Add($cert)
    $added = $true
    $my.Close()
    $env:DAKZO_SIGN = 'true'
    $env:DAKZO_CERT_SHA1 = $cert.Thumbprint
    $env:DAKZO_PUBLISHER = 'DAKZO Systems'
    # Trust the public leaf only on this disposable runner for the subsequent native upgrade test.
    $public = Join-Path $env:RUNNER_TEMP 'DAKZO.cer'
    [IO.File]::WriteAllBytes($public,$cert.Export([X509ContentType]::Cert))
    foreach ($store in 'Root','TrustedPublisher') {
        [void](Import-Certificate -FilePath $public -CertStoreLocation "Cert:\LocalMachine\$store")
    }
    ./scripts/build-release.ps1
    Assert-Signed "dist/DAKZO-Update-$env:APP_VERSION.exe"
    Assert-Signed 'dist/win-unpacked/DAKZO ERP + Factory.exe'
    $feed = Get-Content 'dist/win-unpacked/resources/app-update.yml' -Raw
    if ($feed -notmatch 'publisherName:' -or !$feed.Contains($env:DAKZO_PUBLISHER)) { throw 'Missing update publisher' }
    Assert-Signed 'dist-setup/DAKZO-Setup.exe'
    Assert-Signed 'dist-setup/win-unpacked/DAKZO Setup.exe'
} finally {
    $my.Close()
    $cert.Dispose()
    if ($added) { Remove-Item -LiteralPath $privatePath -DeleteKey -Force }
}
