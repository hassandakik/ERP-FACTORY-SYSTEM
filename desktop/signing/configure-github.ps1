using namespace System.Security.Cryptography.X509Certificates
[CmdletBinding()]
param([string]$Folder = (Join-Path $HOME 'DAKZO-Signing'))
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/identity.ps1"
$repo = 'hassandakik/ERP-FACTORY-SYSTEM'
$environment = 'windows-signing'
$endpoint = "repos/$repo/environments/$environment"
$policy = gh api "$endpoint/deployment-branch-policies" | ConvertFrom-Json
if ($LASTEXITCODE -or $policy.total_count -ne 1 -or $policy.branch_policies[0].name -ne 'main' -or
    $policy.branch_policies[0].type -ne 'branch') { throw 'Restrict windows-signing to the main branch only before uploading.' }
$info = gh api $endpoint | ConvertFrom-Json
if ($LASTEXITCODE -or !$info.deployment_branch_policy.custom_branch_policies) { throw 'Enable selected deployment branches.' }
$pin = (Get-FileHash (Join-Path $Folder 'PC/DAKZO.cer') -Algorithm SHA256).Hash
$existing = gh variable list -R $repo --env $environment --json name,value | ConvertFrom-Json
if ($LASTEXITCODE) { throw 'Cannot check existing variables.' }
$prior = $existing | Where-Object name -eq 'DAKZO_CERT_SHA256'
if ($prior -and $prior.value -ne $pin) { throw 'A different certificate is already configured. Plan a supervised rotation.' }
$password = Read-Host 'Offline backup password' -AsSecureString
$cert = [X509Certificate2]::new((Join-Path $Folder 'PRIVATE.pfx'),$password,
    [X509KeyStorageFlags]::Exportable -bor [X509KeyStorageFlags]::EphemeralKeySet)
try {
    Assert-DakzoIdentity $cert $pin
    if (!$cert.HasPrivateKey) { throw 'Signing key missing' }
    # Rewrap in memory. GitHub never receives the offline backup password.
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    $temporary = [Convert]::ToBase64String($bytes)
    $pfx = [Convert]::ToBase64String($cert.Export([X509ContentType]::Pfx,$temporary))
    $temporary | gh secret set DAKZO_PFX_PASSWORD -R $repo --env $environment
    if ($LASTEXITCODE) { throw 'Password upload failed' }
    $pfx | gh secret set DAKZO_PFX_BASE64 -R $repo --env $environment
    if ($LASTEXITCODE) { throw 'Certificate upload failed' }
    gh variable set DAKZO_CERT_SHA256 -R $repo --env $environment --body $pin
    if ($LASTEXITCODE) { throw 'Fingerprint upload failed' }
    Write-Host "Configured signing for $repo using $pin"
} finally {
    $password.Dispose()
    $cert.Dispose()
    $temporary = $pfx = $bytes = $null
}
