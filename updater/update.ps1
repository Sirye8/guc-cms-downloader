# Replaces the extension files in this folder with the latest GitHub release.
#   update.cmd               update now, then offer the daily check
#   update.cmd -Daily on     check every day at 19:00
#   update.cmd -Daily off    stop the daily check
param(
  [ValidateSet('', 'on', 'off')] [string] $Daily = '',
  [switch] $Quiet,
  [string] $Api = 'https://api.github.com/repos/Sirye8/guc-cms-downloader/releases/latest'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$folder = $PSScriptRoot
$task = 'GUC CMS Downloader update'

function Set-DailyCheck([bool] $On) {
  if (-not $On) {
    Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host 'The daily check is off.'
    return
  }
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$folder\update.ps1`" -Quiet"
  $trigger = New-ScheduledTaskTrigger -Daily -At '19:00'
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries
  Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
  Write-Host 'Checking every day at 19:00. Turn it off with: update.cmd -Daily off'
}

if ($Daily) { Set-DailyCheck ($Daily -eq 'on'); exit }
if (Test-Path "$folder\.git") { Write-Host 'This is a git clone. Update it with: git pull'; exit 1 }

$temp = Join-Path ([IO.Path]::GetTempPath()) ("guc-cms-" + [guid]::NewGuid())
try {
  $current = (Get-Content "$folder\manifest.json" -Raw | ConvertFrom-Json).version
  $release = Invoke-RestMethod $Api -Headers @{ 'User-Agent' = 'guc-cms-downloader-updater' }
  $latest = $release.tag_name -replace '^v', ''
  if ([version] $latest -le [version] $current) {
    Write-Host "Version $current is the latest."
  } else {
    $zip = $release.assets | Where-Object name -eq 'guc-cms-downloader.zip'
    $sum = $release.assets | Where-Object name -eq 'guc-cms-downloader.zip.sha256'
    if (-not $zip -or -not $sum) { throw "Release $latest has no download for this browser." }

    New-Item -ItemType Directory $temp | Out-Null
    Invoke-WebRequest $zip.browser_download_url -OutFile "$temp\new.zip" -UseBasicParsing
    Invoke-WebRequest $sum.browser_download_url -OutFile "$temp\new.sha256" -UseBasicParsing
    $expected = ((Get-Content "$temp\new.sha256" -Raw).Trim() -split '\s+')[0]
    if ((Get-FileHash "$temp\new.zip" -Algorithm SHA256).Hash -ne $expected) { throw 'The download is damaged. Nothing was changed.' }

    Expand-Archive "$temp\new.zip" "$temp\new"
    if ((Get-Content "$temp\new\manifest.json" -Raw | ConvertFrom-Json).version -ne $latest) { throw 'The download does not match the release. Nothing was changed.' }
    # The manifest goes last: the extension restarts itself once it sees the new version there
    Get-ChildItem "$temp\new" -Exclude manifest.json | Copy-Item -Destination $folder -Recurse -Force
    Copy-Item "$temp\new\manifest.json" $folder -Force
    Write-Host "Updated from $current to $latest. Open or reload the CMS and the extension restarts itself."
  }
} catch {
  Write-Host "Couldn't update: $($_.Exception.Message)"
  exit 1
} finally {
  if (Test-Path $temp) { Remove-Item $temp -Recurse -Force }
}

if (-not $Quiet -and -not (Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue)) {
  if ((Read-Host 'Check for updates every day from now on? (y/n)') -eq 'y') { Set-DailyCheck $true }
}
