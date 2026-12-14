$ErrorActionPreference = "Stop"

$installer = Get-ChildItem target/release/bundle/nsis/*.exe | Select-Object -First 1
if (-not $installer) { throw "Windows installer not found" }

$installDir = "C:\MottoSmoke"
if (Test-Path $installDir) { Remove-Item -Recurse -Force $installDir }
$install = Start-Process -FilePath $installer.FullName -ArgumentList "/S", "/D=$installDir" -Wait -PassThru
if ($install.ExitCode -ne 0) { throw "Installer exited with $($install.ExitCode)" }

$exe = Get-ChildItem $installDir -Recurse -Filter motto-desktop.exe | Select-Object -First 1
if (-not $exe) { throw "Motto executable not installed" }

$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9222"
$app = Start-Process -FilePath $exe.FullName -PassThru
$deadline = (Get-Date).AddMinutes(3)
$torReady = $false
$cdpReady = $false
while ((Get-Date) -lt $deadline) {
    if (-not $torReady) {
        $torReady = [bool](Get-NetTCPConnection -LocalPort 19050 -State Listen -ErrorAction SilentlyContinue)
    }
    if (-not $cdpReady) {
        try {
            $response = Invoke-WebRequest -Uri http://127.0.0.1:9222/json/version -UseBasicParsing -TimeoutSec 2
            $cdpReady = $response.StatusCode -eq 200
        } catch {}
    }
    if ($torReady -and $cdpReady) { break }
    Start-Sleep -Seconds 2
}
if (-not $torReady) { throw "Tor sidecar did not open port 19050" }
if (-not $cdpReady) { throw "WebView2 remote debugging did not open port 9222" }

$torJson = & curl.exe -sS --max-time 60 --socks5-hostname 127.0.0.1:19050 https://check.torproject.org/api/ip
if ($LASTEXITCODE -ne 0 -or $torJson -notmatch '"IsTor":true') {
    throw "Tor verification failed: $torJson"
}
Write-Host "Tor verification: $torJson"

try {
    & node scripts/windows-smoke.mjs
    if ($LASTEXITCODE -ne 0) { throw "UI smoke test failed" }
} finally {
    Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 8
    $tor = Get-Process -Name tor -ErrorAction SilentlyContinue
    if ($tor) { throw "tor.exe survived app exit" }
}
