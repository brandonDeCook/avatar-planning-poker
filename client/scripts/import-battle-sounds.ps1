param([string]$Packs = 'C:\Users\brand\Downloads\planning_poker_assets')

# The monster fight's sounds (the user's idea, 2026-12-11), from the packs
# the user supplied: TomMusic's Free Fantasy SFX (swords, spells), the 400
# Sounds Pack (fanfares, whooshes) and 96 Extra SFX (the door, thuds). Each
# becomes a short mono MP3 (at most 3 s, faded out) in public/sounds/battle/:
# audio.js loads them the first time a monster turns up. Needs ffmpeg on the
# PATH.

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$destination = Join-Path $PSScriptRoot '..\public\sounds\battle'
New-Item -ItemType Directory -Path $destination -Force | Out-Null
$work = Join-Path ([IO.Path]::GetTempPath()) "poker-battle-$PID"
New-Item -ItemType Directory -Path $work -Force | Out-Null

$tom = 'Free Fantasy SFX Pack By TomMusic/OGG Files/SFX'
$sources = @{
  'Free Fantasy SFX Pack By TomMusic (1).zip' = @{
    "$tom/Attacks/Sword Attacks Hits and Blocks/Sword Attack 1.ogg" = 'swing-1'
    "$tom/Attacks/Sword Attacks Hits and Blocks/Sword Attack 2.ogg" = 'swing-2'
    "$tom/Attacks/Sword Attacks Hits and Blocks/Sword Impact Hit 1.ogg" = 'hit-1'
    "$tom/Attacks/Sword Attacks Hits and Blocks/Sword Impact Hit 2.ogg" = 'hit-2'
    "$tom/Attacks/Sword Attacks Hits and Blocks/Sword Impact Hit 3.ogg" = 'hit-3'
    "$tom/Attacks/Sword Attacks Hits and Blocks/Sword Parry 1.ogg" = 'guard'
    "$tom/Attacks/Sword Attacks Hits and Blocks/Sword Unsheath 1.ogg" = 'provoke'
    "$tom/Spells/Fireball 1.ogg" = 'fire'
    "$tom/Spells/Spell Impact 2.ogg" = 'thunder'
    "$tom/Spells/Firebuff 1.ogg" = 'charge'
    "$tom/Spells/Firespray 1.ogg" = 'inferno'
    "$tom/Spells/Wave Attack 1.ogg" = 'gust'
    "$tom/Spells/Rock Meteor Throw 1.ogg" = 'crush'
    "$tom/Spells/Rock Wall 1.ogg" = 'stomp'
  }
  '400 Sounds Pack (1).zip' = @{
    'Musical Effects/brass_mystery.wav' = 'monster'
    'Musical Effects/brass_level_start.wav' = 'battle'
    'Musical Effects/brass_level_complete.wav' = 'victory'
    'Musical Effects/brass_defeated.wav' = 'defeat'
    'Musical Effects/brass_negative_quick.wav' = 'leave'
    'Musical Effects/vibraphone_chime_positive.wav' = 'heal'
    'Other/whoosh_1.wav' = 'cast'
    'Retro/power_up.wav' = 'roar'
    'UI/select_3.wav' = 'ready'
  }
  '96 Extra SFX.zip' = @{
    'wooden_door_break.wav' = 'door'
    'impact_heavy_dull.wav' = 'smash'
    'impact_heavy_dull_2.wav' = 'power'
    'human_gulp.wav' = 'potion'
  }
}

$count = 0
try {
  foreach ($archive in $sources.Keys) {
    $zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $Packs $archive))
    try {
      foreach ($entryName in $sources[$archive].Keys) {
        $entry = $zip.GetEntry($entryName)
        if ($null -eq $entry) { throw "Missing clip: $archive / $entryName" }
        $raw = Join-Path $work ([IO.Path]::GetFileName($entryName))
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $raw, $true)
        $out = Join-Path $destination "$($sources[$archive][$entryName]).mp3"
        ffmpeg -loglevel error -y -i $raw -t 3 -af 'afade=t=out:st=2.6:d=0.4' -ac 1 -b:a 96k $out
        if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed on $entryName" }
        $count++
      }
    } finally { $zip.Dispose() }
  }
} finally { Remove-Item -Recurse -Force $work }
Write-Output "Imported $count battle sounds."
