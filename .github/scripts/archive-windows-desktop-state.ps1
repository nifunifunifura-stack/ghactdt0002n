$ErrorActionPreference = "Stop"

$stateRoot = Join-Path $env:RUNNER_TEMP "windows-desktop-state"
$archivePath = Join-Path $env:RUNNER_TEMP "windows-desktop-state.zip"
if (Test-Path -LiteralPath $stateRoot) {
  Remove-Item -LiteralPath $stateRoot -Recurse -Force
}
if (Test-Path -LiteralPath $archivePath) {
  Remove-Item -LiteralPath $archivePath -Force
}
New-Item -ItemType Directory -Path $stateRoot -Force | Out-Null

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

$copiedDirectories = 0
foreach ($entry in $locations.GetEnumerator()) {
  if (-not (Test-Path -LiteralPath $entry.Value -PathType Container)) {
    continue
  }

  $destination = Join-Path $stateRoot $entry.Key
  New-Item -ItemType Directory -Path $destination -Force | Out-Null
  $robocopyArgs = @(
    $entry.Value, $destination, "/E", "/XJ", "/R:1", "/W:1",
    "/NFL", "/NDL", "/NJH", "/NJS"
  )
  if ($entry.Key -eq "ChromeProfile") {
    $robocopyArgs += @(
      "/XD",
      (Join-Path $entry.Value "Cache"),
      (Join-Path $entry.Value "Code Cache"),
      (Join-Path $entry.Value "GPUCache"),
      (Join-Path $entry.Value "Service Worker\CacheStorage")
    )
  }

  & robocopy.exe @robocopyArgs | Out-Null
  if ($LASTEXITCODE -ge 8) {
    throw "Could not archive '$($entry.Key)' (robocopy exit code $LASTEXITCODE)."
  }
  $copiedDirectories++
}

if ($copiedDirectories -eq 0) {
  throw "No Windows profile directories were available to archive."
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
  $stateRoot,
  $archivePath,
  [System.IO.Compression.CompressionLevel]::Fastest,
  $false
)
Write-Host "Archived $copiedDirectories Windows profile directories."
