# Disposable identity only. Does not import trust, contact GitHub or use production credentials.
using namespace System.Security.Cryptography.X509Certificates
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/identity.ps1"
$folder = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
$testPassword = [guid]::NewGuid().ToString()
function Read-Host { param($Prompt,[switch]$AsSecureString) ConvertTo-SecureString $testPassword -AsPlainText -Force }
function gh {
    $global:LASTEXITCODE = 0
    if ($args[0] -eq 'api') {
        if ($args[1] -like '*/deployment-branch-policies') {
            return '{"total_count":1,"branch_policies":[{"name":"main","type":"branch"}]}'
        }
        return '{"deployment_branch_policy":{"custom_branch_policies":true}}'
    }
    if ($args[0] -eq 'secret') { $uploads[$args[2]] = ($input | Out-String).Trim(); return }
    if ($args[1] -eq 'list') { return '[]' }
    if ($args[1] -eq 'set') { $uploads.pin = $args[-1]; return }
    throw 'Unexpected GitHub operation'
}
$uploads = @{}
try {
    & "$PSScriptRoot/create-identity.ps1" -Folder $folder
    $leaf = [X509Certificate2]::new((Join-Path $folder 'PC/DAKZO.cer'))
    $pin = Get-DakzoHash $leaf
    if ($leaf.HasPrivateKey -or (Get-ChildItem "$folder/PC" -Filter *.pfx)) { throw 'Private key in public kit' }
    $refused = $false
    try { Assert-DakzoIdentity $leaf ('0' * 64) } catch { $refused = $true }
    if (!$refused) { throw 'Accepted bad fingerprint' }
    & "$PSScriptRoot/configure-github.ps1" -Folder $folder
    if ($uploads.pin -ne $pin -or $uploads.DAKZO_PFX_PASSWORD -eq $testPassword) { throw 'Invalid provisioning' }
    $roundtrip = [X509Certificate2]::new([Convert]::FromBase64String($uploads.DAKZO_PFX_BASE64),
        $uploads.DAKZO_PFX_PASSWORD, [X509KeyStorageFlags]::EphemeralKeySet)
    Assert-DakzoIdentity $roundtrip $pin
    if (!$roundtrip.HasPrivateKey) { throw 'Missing signing key' }
    Write-Host 'Disposable certificate roundtrip and fingerprint checks passed.'
} finally {
    if ($leaf) { $leaf.Dispose() }
    if ($roundtrip) { $roundtrip.Dispose() }
    if (Test-Path $folder) { Remove-Item -LiteralPath $folder -Recurse -Force }
}
