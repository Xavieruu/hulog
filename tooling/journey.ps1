[CmdletBinding()]
param([string]$AndroidId, [switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
function Invoke-JourneyCommand($Executable) {
    # Windows PowerShell treats redirected native warnings as errors.
    $ErrorActionPreference = 'Continue'
    & $Executable @args
    if ($LASTEXITCODE -ne 0) { throw "Journey step failed ($LASTEXITCODE)" }
}
$saved = @{}
foreach ($name in @('HULOG_JOURNEY','HULOG_ANDROID_ID','HULOG_ADB','FLUTTER_ROOT')) {
    $saved[$name] = [Environment]::GetEnvironmentVariable($name)
}
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $env:FLUTTER_ROOT = Split-Path (Split-Path (Get-Command flutter).Source)
    $env:HULOG_ANDROID_ID = $AndroidId
    if ($AndroidId) {
        $env:HULOG_ADB = (Get-Command adb).Source
        $physical = & $env:HULOG_ADB -s $AndroidId shell getprop ro.kernel.qemu
        if ($LASTEXITCODE -ne 0 -or $physical -eq '1') { throw 'Connect an authorized physical Android phone' }
        $sdk = Split-Path (Split-Path $env:HULOG_ADB)
        $aapt = Get-ChildItem (Join-Path $sdk 'build-tools') -Filter 'aapt.exe' -Recurse |
            Sort-Object FullName -Descending | Select-Object -First 1
        if (!$aapt) { throw 'Android build tools are required to verify app isolation' }
        $env:HULOG_JOURNEY = 'true'
        Push-Location apps/mobile
        try {
            Invoke-JourneyCommand flutter build apk --debug --no-pub --target integration_test/journey_test.dart
            $info = & $aapt.FullName dump badging build/app/outputs/flutter-apk/app-debug.apk
            if ($LASTEXITCODE -ne 0 -or !($info -match "^package: name='app\.hulog\.hulog\.journey'")) {
                throw 'Refusing to install an APK without the isolated journey ID'
            }
        } finally { Pop-Location }
    }
    if (!$SkipBuild) { Invoke-JourneyCommand corepack pnpm --dir apps/web exec next build --webpack }
    Invoke-JourneyCommand corepack pnpm exec playwright test
} finally {
    Pop-Location
    foreach ($name in $saved.Keys) { [Environment]::SetEnvironmentVariable($name, $saved[$name]) }
}
