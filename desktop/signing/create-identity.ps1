# Run once on the owner's computer, never on a shared PC or a build runner.
using namespace System.Security.Cryptography
using namespace System.Security.Cryptography.X509Certificates
[CmdletBinding()]
param([string]$Folder = (Join-Path $HOME 'DAKZO-Signing'))
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/identity.ps1"
if (Test-Path $Folder) { throw 'Folder exists. Reuse the existing signing identity. Do not create a key for each release.' }
$password = Read-Host 'Choose a strong offline backup password (at least 16 characters)' -AsSecureString
if ($password.Length -lt 16) { throw 'Use at least 16 characters.' }
$key = [RSA]::Create()
$key.KeySize = 3072
try {
    $request = [CertificateRequest]::new('CN=DAKZO Systems', $key, [HashAlgorithmName]::SHA256, [RSASignaturePadding]::Pkcs1)
    $request.CertificateExtensions.Add([X509BasicConstraintsExtension]::new($false,$false,0,$true))
    $request.CertificateExtensions.Add([X509KeyUsageExtension]::new([X509KeyUsageFlags]::DigitalSignature,$true))
    $purposes = [OidCollection]::new()
    [void]$purposes.Add([Oid]::new('1.3.6.1.5.5.7.3.3'))
    $request.CertificateExtensions.Add([X509EnhancedKeyUsageExtension]::new($purposes,$true))
    $now = [DateTimeOffset]::UtcNow
    $cert = $request.CreateSelfSigned($now.AddMinutes(-5),$now.AddYears(5))
    $fingerprint = Get-DakzoHash $cert
    Assert-DakzoIdentity $cert $fingerprint
    $public = Join-Path $Folder 'PC'
    [void][IO.Directory]::CreateDirectory($public)
    [IO.File]::WriteAllBytes((Join-Path $Folder 'PRIVATE.pfx'),$cert.Export([X509ContentType]::Pfx,$password))
    [IO.File]::WriteAllBytes((Join-Path $public 'DAKZO.cer'),$cert.Export([X509ContentType]::Cert))
    Copy-Item "$PSScriptRoot/identity.ps1","$PSScriptRoot/enroll-pc.ps1" -Destination $public
    Write-Host "Record this SHA-256 separately: $fingerprint"
    Write-Host "Only distribute $public. Keep PRIVATE.pfx and its password private. Expires $($cert.NotAfter)."
} finally {
    if ($cert) { $cert.Dispose() }
    $key.Dispose()
    $password.Dispose()
}
