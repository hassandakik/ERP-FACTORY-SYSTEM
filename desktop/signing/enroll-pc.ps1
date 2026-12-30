#Requires -RunAsAdministrator
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^[0-9A-Fa-f]{64}$')][string]$Fingerprint,
    [switch]$Remove
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/identity.ps1"
$public = Join-Path $PSScriptRoot 'DAKZO.cer'
if ((Get-FileHash -LiteralPath $public -Algorithm SHA256).Hash -ne $Fingerprint) {
    throw 'Wrong certificate file. Check the fingerprint with the owner.'
}
$cert = [Security.Cryptography.X509Certificates.X509Certificate2]::new($public)
if ($cert.HasPrivateKey) { throw 'Never distribute the private signing key.' }
if (!$Remove) { Assert-DakzoIdentity $cert $Fingerprint }
foreach ($store in 'Root','TrustedPublisher') {
    $location = "Cert:\LocalMachine\$store"
    $target = Join-Path $location $cert.Thumbprint
    if (Test-Path -LiteralPath $target) {
        if ((Get-DakzoHash (Get-Item -LiteralPath $target)) -ne $Fingerprint) { throw 'Unexpected local certificate' }
        if ($Remove) { Remove-Item -LiteralPath $target }
    } elseif (!$Remove) {
        [void](Import-Certificate -FilePath $public -CertStoreLocation $location)
        Assert-DakzoIdentity (Get-Item -LiteralPath $target) $Fingerprint
    }
}
if ($Remove) { Write-Host 'Removed DAKZO trust on this PC.'; return }
$setup = Join-Path $PSScriptRoot 'DAKZO-Setup.exe'
if (Test-Path -LiteralPath $setup) {
    Assert-DakzoSignature $setup $Fingerprint
    Write-Host 'Signed setup verified. Close this administrator window and run DAKZO-Setup.exe normally.'
} else {
    Write-Host 'DAKZO certificate installed. No setup file was checked.'
}
