param(
    [ValidateSet('Save', 'Read')]
    [string]$Mode = 'Save'
)

$ErrorActionPreference = 'Stop'
$credentialPath = Join-Path $PSScriptRoot '..\playwright\.auth\credentials.json'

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
        $encryptedPassword = ConvertFrom-SecureString -SecureString $password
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
    $password = ConvertTo-SecureString -String $credentials.encryptedPassword
    $pointer = [IntPtr]::Zero
    try {
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
        @{
            username = $credentials.username
            password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
        } | ConvertTo-Json -Compress
    }
    finally {
        if ($pointer -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        }
        $password.Dispose()
    }
}
