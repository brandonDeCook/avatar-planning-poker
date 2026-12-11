param([string]$Archive = 'C:\Users\brand\Downloads\planning_poker_assets\400 Sounds Pack (1).zip')

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$destination = Join-Path $PSScriptRoot '..\public\sounds'
New-Item -ItemType Directory -Path $destination -Force | Out-Null
$clips = @{
  'Card and Board/card_draw_1.wav' = 'card-1.wav'
  'Card and Board/card_draw_2.wav' = 'card-2.wav'
  'Card and Board/card_draw_3.wav' = 'card-3.wav'
  'Card and Board/card_fan_2.wav' = 'reveal.wav'
  'Materials/paper_scrunch.wav' = 'paper.wav'
  'UI/select_1.wav' = 'tick.wav'
  'UI/pop_1.wav' = 'wave.wav'
  'UI/pop_3.wav' = 'laugh.wav'
  'Musical Effects/harpsichord_chime_positive.wav' = 'thumbs-up.wav'
  'Musical Effects/harpsichord_negative_quick.wav' = 'facepalm.wav'
  'Musical Effects/harpsichord_positive_long.wav' = 'consensus.wav'
  'Musical Effects/music_box_chime_positive.wav' = 'story.wav'
}
$zip = [IO.Compression.ZipFile]::OpenRead($Archive)
try {
  foreach ($source in $clips.Keys) {
    $entry = $zip.GetEntry($source)
    if ($null -eq $entry) { throw "Missing clip: $source" }
    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $destination $clips[$source]), $true)
  }
} finally { $zip.Dispose() }
Write-Output "Imported $($clips.Count) sound clips."
