# Owner-only bootstrap. Start in elevated Windows PowerShell or PowerShell 7.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$repo = 'hassandakik/ERP-FACTORY-SYSTEM'
$environment = 'windows-signing'
$folder = Join-Path $HOME 'DAKZO-Signing'
$revision = '1c56d528738a98b5d7c776861f995b61f8344b98'
$expected = @{
    'configure-github.ps1' = '53f2f8f7c6d2966fe9ade90ac58a7b9182f7c1be1b97b8aa0695203b034fc285'
    'create-identity.ps1' = 'a527aa3e186e8b0748e9c31a6e741d52f6cfbe7db5384d2fd0d1ebd7b7b7338d'
    'enroll-pc.ps1' = '2e04ac9911e248cf6173c3615058f4ef368e3ef4008ad03c278957354cb7efae'
    'identity.ps1' = 'b5e96903e3dd09abba708309f46ee7a30ad5a5bed864cd45d137f2577632de51'
}

function Install-ToolIfMissing([string]$Path, [string]$Id) {
    if (Test-Path -LiteralPath $Path -PathType Leaf) { return }
    if (!(Get-Command winget.exe -ErrorAction SilentlyContinue)) { throw 'Install Microsoft App Installer for WinGet, then retry.' }
    Write-Host "Installing $Id from WinGet"
    winget.exe install --id $Id --exact --source winget --scope machine
    if (!(Test-Path -LiteralPath $Path -PathType Leaf)) { throw "Installation of $Id did not finish. Retry after installation." }
}

function Get-VerifiedScripts([string]$Destination) {
    foreach ($name in $expected.Keys) {
        $out = Join-Path $Destination $name
        Invoke-WebRequest -Uri "https://raw.githubusercontent.com/$repo/$revision/desktop/signing/$name" -OutFile $out
        if ((Get-FileHash -LiteralPath $out -Algorithm SHA256).Hash -ne $expected[$name]) {
            throw "Unexpected content in $name. Nothing was executed."
        }
    }
}

function Confirm-GitHub {
    $env:GH_HOST = 'github.com'
    $login = gh api user --jq .login 2>$null
    if ($LASTEXITCODE) {
        gh auth login --hostname github.com --git-protocol https --web
        if ($LASTEXITCODE) { throw 'GitHub login failed.' }
        $login = gh api user --jq .login
    }
    $admin = gh api "repos/$repo" --jq .permissions.admin
    if ($LASTEXITCODE -or $admin -ne 'true') { throw "Sign in with an administrator account for $repo." }
    Write-Host "GitHub account $login verified for $repo"
    $policies = gh api "repos/$repo/environments/$environment/deployment-branch-policies" | ConvertFrom-Json
    if ($LASTEXITCODE -or $policies.total_count -ne 1 -or $policies.branch_policies[0].type -ne 'branch' -or
        $policies.branch_policies[0].name -ne 'main') { throw 'Signing must be restricted to main.' }
}

function Get-SigningState {
    $settings = gh variable list -R $repo --env $environment --json name,value | ConvertFrom-Json
    if ($LASTEXITCODE) { throw 'Could not read GitHub environment variables.' }
    $names = @(gh secret list -R $repo --env $environment --json name --jq '.[].name')
    if ($LASTEXITCODE) { throw 'Could not read the signing secret names.' }
    return @{
        Pin = ($settings | Where-Object name -eq 'DAKZO_CERT_SHA256').value
        HasPassword = $names -contains 'DAKZO_PFX_PASSWORD'
        HasKey = $names -contains 'DAKZO_PFX_BASE64'
    }
}

function Set-OwnerIdentity([string]$Scripts) {
    $state = Get-SigningState
    if (!(Test-Path -LiteralPath $folder)) {
        if ($state.Pin -or $state.HasKey -or $state.HasPassword) { throw 'GitHub already has signing material. Restore your original DAKZO-Signing folder.' }
        & "$Scripts/create-identity.ps1" -Folder $folder
    }
    $pc = Join-Path $folder 'PC'
    $cert = Join-Path $pc 'DAKZO.cer'
    if (!(Test-Path "$folder/PRIVATE.pfx") -or !(Test-Path $cert)) { throw 'Incomplete local identity. Restore your backup.' }
    foreach ($name in 'identity.ps1','enroll-pc.ps1') {
        if ((Get-FileHash -LiteralPath (Join-Path $pc $name)).Hash -ne $expected[$name]) { throw "Unexpected PC helper $name" }
    }
    $pin = (Get-FileHash -LiteralPath $cert -Algorithm SHA256).Hash
    if ($state.Pin -and $state.Pin -ne $pin) { throw 'Local certificate differs from GitHub. No changes made.' }
    if (!$state.Pin -or !$state.HasKey -or !$state.HasPassword) {
        if (!$state.Pin -and $state.HasKey) { throw 'An unpinned GitHub key already exists. Verify it before replacing it.' }
        & "$Scripts/configure-github.ps1" -Folder $folder
        $state = Get-SigningState
    }
    if (!$state.HasKey -or !$state.HasPassword -or $state.Pin -ne $pin) { throw 'GitHub verification failed.' }
    & "$pc/enroll-pc.ps1" -Fingerprint $pin
    Write-Host "Configuration complete. Keep PRIVATE.pfx offline. Share only $pc"
    Write-Host "Send this SHA-256 separately: $pin"
}

if ($env:OS -ne 'Windows_NT') { throw 'Requires Windows.' }
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Open PowerShell as Administrator and retry.' }
if ($PSVersionTable.PSVersion.Major -lt 7) {
    $pwsh = Join-Path $env:ProgramFiles 'PowerShell\7\pwsh.exe'
    Install-ToolIfMissing $pwsh 'Microsoft.PowerShell'
    & $pwsh -NoProfile -File $PSCommandPath
    if ($LASTEXITCODE) { throw 'Owner setup did not finish. See the error above.' }
    return
}
$cli = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'
Install-ToolIfMissing $cli 'GitHub.cli'
$env:Path = (Split-Path $cli) + ';' + $env:Path
if ((Get-Command gh).Source -ne $cli) { throw 'Unexpected GitHub CLI. Start a clean PowerShell session.' }
$work = [IO.Directory]::CreateDirectory((Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))).FullName
try {
    Get-VerifiedScripts $work
    Confirm-GitHub
    Set-OwnerIdentity $work
} finally {
    Remove-Item -LiteralPath $work -Recurse -Force
}
