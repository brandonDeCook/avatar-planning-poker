param([string]$Packs = 'C:\Users\brand\Downloads\planning_poker_assets')

# The monster fight's sounds (the user's idea, 2026-12-11), from the packs
# the user supplied: TomMusic's Free Fantasy SFX (swords, spells), the 400
# Sounds Pack (fanfares, whooshes) and 96 Extra SFX (the door, thuds), and
# the menu's tones from ObsydianX's Interface SFX Pack 1 (CC0, style 2: the
# short ones). Each becomes a short mono MP3 (at most 3 s, faded out; a menu
# tone 0.7 s, its silence cut) in public/sounds/battle/: audio.js loads them
# the first time a monster turns up. And the fight's music, Battle
# Background Music Vol 1: each track whole, stereo, made to loop (no fade),
# fetched one a fight. Needs ffmpeg on the PATH.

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
    "$tom/Spells/Ice Barrage 1.ogg" = 'frost'
    "$tom/Spells/Ice Freeze 1.ogg" = 'chill'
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
  'inteface_sfx_pack_1_wav.zip' = @{
    'Wav/Cursor_tones/cursor_style_2.wav' = 'ui-cursor'
    'Wav/Confirm_tones/style2/confirm_style_2_001.wav' = 'ui-confirm'
    'Wav/Back_tones/style2/back_style_2_001.wav' = 'ui-back'
    'Wav/Error_tones/style2/error_style_2_001.wav' = 'ui-error'
  }
  'Battle Background Music Vol 1.zip' = @{
    'Battle Background Music Vol 1/Double Axe.wav' = 'music-double-axe'
    'Battle Background Music Vol 1/Espada.wav' = 'music-espada'
    'Battle Background Music Vol 1/Machado.wav' = 'music-machado'
    'Battle Background Music Vol 1/Marreta.wav' = 'music-marreta'
    'Battle Background Music Vol 1/Martelo.wav' = 'music-martelo'
    'Battle Background Music Vol 1/Tambor.wav' = 'music-tambor'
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
        $name = $sources[$archive][$entryName]
        $out = Join-Path $destination "$name.mp3"
        if ($name -like 'music-*') { ffmpeg -loglevel error -y -i $raw -ac 2 -b:a 112k $out }
        elseif ($name -like 'ui-*') { ffmpeg -loglevel error -y -i $raw -t 0.7 -af 'afade=t=out:st=0.55:d=0.15' -ac 1 -b:a 96k $out }
        else { ffmpeg -loglevel error -y -i $raw -t 3 -af 'afade=t=out:st=2.6:d=0.4' -ac 1 -b:a 96k $out }
        if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed on $entryName" }
        $count++
      }
    } finally { $zip.Dispose() }
  }
} finally { Remove-Item -Recurse -Force $work }
Write-Output "Imported $count battle sounds."
