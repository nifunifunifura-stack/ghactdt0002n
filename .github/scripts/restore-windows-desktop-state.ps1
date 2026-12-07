$ErrorActionPreference = "Stop"

$encryptedPath = Join-Path $env:RUNNER_TEMP "windows-desktop-state.enc"
if (-not (Test-Path -LiteralPath $encryptedPath -PathType Leaf)) {
  Write-Host "No previous Windows profile cache was found."
  exit 0
}

$archivePath = Join-Path $env:RUNNER_TEMP "windows-desktop-state.zip"
$stateRoot = Join-Path $env:RUNNER_TEMP "windows-desktop-state-restored"
if (Test-Path -LiteralPath $archivePath) {
  Remove-Item -LiteralPath $archivePath -Force
}
if (Test-Path -LiteralPath $stateRoot) {
  Remove-Item -LiteralPath $stateRoot -Recurse -Force
}

& node .github/scripts/windows-desktop-state.js decrypt $encryptedPath $archivePath
if ($LASTEXITCODE -ne 0) {
  throw "Could not decrypt the previous Windows profile cache."
}
Expand-Archive -LiteralPath $archivePath -DestinationPath $stateRoot -Force

$locations = [ordered]@{
  "Desktop" = Join-Path $env:USERPROFILE "Desktop"
  "Documents" = Join-Path $env:USERPROFILE "Documents"
  "Downloads" = Join-Path $env:USERPROFILE "Downloads"
  "Pictures" = Join-Path $env:USERPROFILE "Pictures"
  "Videos" = Join-Path $env:USERPROFILE "Videos"
  "Music" = Join-Path $env:USERPROFILE "Music"
  "LocalPrograms" = Join-Path $env:LOCALAPPDATA "Programs"
  "ChromeProfile" = Join-Path $env:LOCALAPPDATA "Google\Chrome\User Data"
}

foreach ($entry in $locations.GetEnumerator()) {
  $source = Join-Path $stateRoot $entry.Key
  if (-not (Test-Path -LiteralPath $source -PathType Container)) {
    continue
  }

  New-Item -ItemType Directory -Path $entry.Value -Force | Out-Null
  & robocopy.exe $source $entry.Value /E /XJ /R:1 /W:1 /NFL /NDL /NJH /NJS | Out-Null
  if ($LASTEXITCODE -ge 8) {
    throw "Could not restore '$($entry.Key)' (robocopy exit code $LASTEXITCODE)."
  }
}

Write-Host "Restored Windows profile files from the encrypted cache."
