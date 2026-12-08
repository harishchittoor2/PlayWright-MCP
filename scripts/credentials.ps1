param(
    [ValidateSet('Save', 'Read')]
    [string]$Mode = 'Save'
)

$ErrorActionPreference = 'Stop'
$credentialPath = Join-Path $PSScriptRoot '..\playwright\.auth\credentials.json'
Add-Type -AssemblyName System.Security

function Protect-SecureString {
    param([Security.SecureString]$Value)

    $pointer = [IntPtr]::Zero
    try {
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Value)
        $length = [Runtime.InteropServices.Marshal]::ReadInt32($pointer, -4)
        $plainBytes = New-Object byte[] ($length)
        [Runtime.InteropServices.Marshal]::Copy($pointer, $plainBytes, 0, $length)
        $protectedBytes = [Security.Cryptography.ProtectedData]::Protect(
            $plainBytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser
        )
        return [Convert]::ToBase64String($protectedBytes)
    }
    finally {
        if ($plainBytes) {
            [Array]::Clear($plainBytes, 0, $plainBytes.Length)
        }
        if ($pointer -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        }
    }
}

function Read-ProtectedString {
    param([string]$Value)

    $protectedBytes = [Convert]::FromBase64String($Value)
    $plainBytes = $null
    try {
        $plainBytes = [Security.Cryptography.ProtectedData]::Unprotect(
            $protectedBytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser
        )
        return [Text.Encoding]::Unicode.GetString($plainBytes, 0, $plainBytes.Length)
    }
    finally {
        if ($plainBytes) {
            [Array]::Clear($plainBytes, 0, $plainBytes.Length)
        }
        if ($protectedBytes) {
            [Array]::Clear($protectedBytes, 0, $protectedBytes.Length)
        }
    }
}

if ($Mode -eq 'Save') {
    $username = Read-Host 'Dynamics sign-in email'
    if ([string]::IsNullOrWhiteSpace($username)) {
        throw 'A sign-in email is required.'
    }
    $password = Read-Host 'Dynamics password (encrypted for your Windows account)' -AsSecureString
    try {
        if ($password.Length -eq 0) {
            throw 'A password is required.'
        }
        $encryptedPassword = Protect-SecureString $password
        $null = New-Item -ItemType Directory -Force -Path (Split-Path $credentialPath)
        @{
            username = $username.Trim()
            encryptedPassword = $encryptedPassword
        } | ConvertTo-Json | Set-Content -LiteralPath $credentialPath -Encoding UTF8
        Write-Host 'Encrypted credentials saved. Run npm run auth to sign in.'
    }
    finally {
        $password.Dispose()
    }
}
else {
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    if (-not (Test-Path -LiteralPath $credentialPath)) {
        throw 'No saved credentials. Run npm run credentials first.'
    }
    $credentials = Get-Content -LiteralPath $credentialPath -Raw | ConvertFrom-Json
    if ([string]::IsNullOrWhiteSpace($credentials.username) -or
        [string]::IsNullOrWhiteSpace($credentials.encryptedPassword)) {
        throw 'The credentials file is invalid. Run npm run credentials again.'
    }
    $password = Read-ProtectedString $credentials.encryptedPassword
    try {
        @{
            username = $credentials.username
            password = $password
        } | ConvertTo-Json -Compress
    }
    finally {
        if ($password) {
            $password = $null
        }
    }
}
