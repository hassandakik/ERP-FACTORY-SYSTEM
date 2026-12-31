# Shared validation for the owner, release runner and PC enrollment.
function Get-DakzoHash([System.Security.Cryptography.X509Certificates.X509Certificate2]$Certificate) {
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($Certificate.RawData)).Replace('-', '') }
    finally { $sha.Dispose() }
}

function Assert-DakzoIdentity($Certificate, [string]$Fingerprint) {
    if ($Fingerprint -notmatch '^[A-Fa-f0-9]{64}$' -or (Get-DakzoHash $Certificate) -ne $Fingerprint) {
        throw 'The certificate does not match the SHA-256 fingerprint supplied by the administrator.'
    }
    if ($Certificate.Subject -ne 'CN=DAKZO Systems' -or $Certificate.Issuer -ne $Certificate.Subject) {
        throw 'Unexpected certificate identity.'
    }
    if ($Certificate.NotBefore -gt (Get-Date) -or $Certificate.NotAfter -le (Get-Date)) {
        throw 'Certificate outside its validity period.'
    }
    $basic = $Certificate.Extensions['2.5.29.19']
    $usage = $Certificate.Extensions['2.5.29.15']
    $eku = $Certificate.Extensions['2.5.29.37']
    if (!$basic -or !$basic.Critical -or $basic.CertificateAuthority -or
        !$usage -or $usage.KeyUsages -ne [Security.Cryptography.X509Certificates.X509KeyUsageFlags]::DigitalSignature -or
        !$eku -or $eku.EnhancedKeyUsages.Count -ne 1 -or $eku.EnhancedKeyUsages[0].Value -ne '1.3.6.1.5.5.7.3.3') {
        throw 'Expected a non-CA certificate restricted to code signing.'
    }
}

function Assert-DakzoSignature([string]$File, [string]$Fingerprint) {
    $signature = Get-AuthenticodeSignature -LiteralPath $File
    if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate) {
        throw "Missing timestamp or invalid Windows signature on $File"
    }
    Assert-DakzoIdentity $signature.SignerCertificate $Fingerprint
}
