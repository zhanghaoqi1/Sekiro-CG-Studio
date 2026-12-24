param([Parameter(Mandatory=$true)][string]$Request)
$ErrorActionPreference='Stop'
$q=Get-Content -LiteralPath $Request -Raw -Encoding utf8|ConvertFrom-Json
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class MapNativeDll { [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] public static extern bool SetDllDirectory(string p); }'
[MapNativeDll]::SetDllDirectory([string]$q.gameDirectory)|Out-Null
Add-Type -LiteralPath $q.soulsDll
[IO.Directory]::CreateDirectory([string]$q.cache)|Out-Null
$msb=[SoulsFormats.MSBS]::Read([string]$q.source)
$map=[IO.Path]::GetFileName([string]$q.source).Split('.')[0]
$offsets=@($msb.Events.MapOffsets)
if($offsets.Count -gt 1){throw 'Multiple MSBS MapOffset events are ambiguous; refusing an arbitrary coordinate correction'}
$mapOffset=$null
if($offsets.Count -eq 1){$o=$offsets[0];$mapOffset=@{position=@($o.Position.X,$o.Position.Y,$o.Position.Z);rotationY=$o.Degree;eventName=$o.Name}}
$parts=@($msb.Parts.MapPieces|ForEach-Object {@{name=$_.Name;model=$_.ModelName;position=@($_.Position.X,$_.Position.Y,$_.Position.Z);rotation=@($_.Rotation.X,$_.Rotation.Y,$_.Rotation.Z);scale=@($_.Scale.X,$_.Scale.Y,$_.Scale.Z)}})
$models=[Collections.Generic.List[object]]::new();$missing=[Collections.Generic.List[object]]::new()
foreach($model in @($parts.model|Sort-Object -Unique)){
 if($model -notmatch '^m\d+$'){$missing.Add(@{model=$model;reason='Unsupported map piece model name'});continue}
 $source=$null
 foreach($root in $q.roots){
  foreach($extension in @('.mapbnd.dcx','.mapbnd')){
   $candidate=Join-Path $root "map/$map/$($map)_$($model.Substring(1))$extension"
   if(Test-Path -LiteralPath $candidate -PathType Leaf){$source=$candidate;break}
  }
  if($source){break}
 }
 if(-not $source){$missing.Add(@{model=$model;reason='Map binder not found in selected mod or game directory'});continue}
 try{
  $sourceHash=(Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToLowerInvariant()
  # Hash every binder, including same-size replacements with preserved timestamps.
  $key=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes("$source|$sourceHash"))).Substring(0,24)
  $target=Join-Path $q.cache "$model-$key.flver"
  if(-not(Test-Path -LiteralPath $target)){
   $binder=[SoulsFormats.BND4]::Read([string]$source)
   $entries=@($binder.Files|Where-Object {$_.Name -match '\.flver(?:\.dcx)?$' -and $_.Name -notmatch '_s\.flver(?:\.dcx)?$'})
   if($entries.Count -ne 1){throw "Expected one normal FLVER, found $($entries.Count)"}
   [IO.File]::WriteAllBytes($target,$entries[0].Bytes)
  }
  $models.Add(@{model=$model;source=$source;sourceHash=$sourceHash;path=$target})
 }catch{$missing.Add(@{model=$model;source=$source;reason=$_.Exception.Message})}
}
@{mapOffset=$mapOffset;parts=$parts;models=@($models.ToArray());missing=@($missing.ToArray())}|ConvertTo-Json -Depth 12 -Compress|Set-Content -LiteralPath $q.result -Encoding utf8
