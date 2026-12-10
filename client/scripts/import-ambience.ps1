param(
  [string]$Archive = 'C:\Users\brand\Downloads\planning_poker_assets\Free Fantasy SFX Pack By TomMusic (1).zip',
  [string]$Tavern = 'C:\Users\brand\Downloads\planning_poker_assets\tavern_ambience.mp3'
)

# Each location's background sound (the user's picks, 2026-12-10), about a
# minute of each as a small MP3: the outdoors is TomMusic's "Forest Night"
# loop, the tavern a minute from the middle of tavern_ambience.mp3. audio.js
# blends each clip's end into its start, so the loop has no seam. Needs
# ffmpeg on the PATH.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$destination = Join-Path $PSScriptRoot '..\public\sounds'
New-Item -ItemType Directory -Path $destination -Force | Out-Null
$work = Join-Path ([IO.Path]::GetTempPath()) "poker-ambience-$PID"
New-Item -ItemType Directory -Path $work -Force | Out-Null
try {
  $zip = [IO.Compression.ZipFile]::OpenRead($Archive)
  try {
    $entry = $zip.GetEntry('Free Fantasy SFX Pack By TomMusic/WAV Files/BGS Loops/Forest Night/Forest Night.wav')
    if ($null -eq $entry) { throw 'Missing Forest Night.wav' }
    $forest = Join-Path $work 'forest-night.wav'
    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $forest, $true)
  } finally { $zip.Dispose() }
  & ffmpeg -hide_banner -loglevel error -y -i $forest -ac 2 -b:a 128k (Join-Path $destination 'ambience-outside.mp3')
  if ($LASTEXITCODE) { throw 'ffmpeg failed on the forest' }
  & ffmpeg -hide_banner -loglevel error -y -ss 30 -t 62 -i $Tavern -ac 2 -b:a 128k (Join-Path $destination 'ambience-tavern.mp3')
  if ($LASTEXITCODE) { throw 'ffmpeg failed on the tavern' }
} finally { Remove-Item -Recurse -Force $work }
Write-Output 'Imported the tavern and outdoors ambience.'
