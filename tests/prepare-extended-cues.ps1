param([string]$Request,[string]$Output)
$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$q=Get-Content -LiteralPath $Request -Raw -Encoding utf8|ConvertFrom-Json
Add-Type -LiteralPath $q.soulsDll
foreach($kind in @('sound','fx')){
 $event=$q.cuts.events|Where-Object kind -CEQ $kind|Select-Object -First 1
 $capsule=$event.native.template;$m=[SoulsFormats.MQB]::Read([string]$capsule.dataPath);$d=$m.Cuts[$capsule.cutIndex].Timelines[$capsule.timeline].Dispositions[$capsule.disposition]
 $fresh=[SoulsFormats.MQB]::Read([string]$capsule.dataPath);$marker=$fresh.Cuts[$capsule.cutIndex].Timelines[$capsule.timeline].Dispositions[$capsule.disposition].CustomData[0]
 $marker.Name='futureMarker';$marker.Value=[Convert]::ChangeType(7331,$marker.Value.GetType());$d.CustomData.Add($marker)
 $m.Resources[$d.ResourceIndex].Path='portable-preserve-'+$kind
 if($kind -eq 'fx'){($d.CustomData|Where-Object Name -CEQ 'sfxId').Name='sfxID';$fxValue=$event.native.fields.sfxId;$event.native.fields.PSObject.Properties.Remove('sfxId');$event.native.fields|Add-Member -NotePropertyName sfxID -NotePropertyValue $fxValue}
 $event.native.fields|Add-Member -NotePropertyName futureMarker -NotePropertyValue 7331
 $file=Join-Path $Output ('extended-'+$kind+'.mqb');$m.Write($file);$capsule.dataPath=$file;$capsule.dataHash=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
}
$q.output=Join-Path $Output 'export';[IO.Directory]::CreateDirectory($q.output)|Out-Null;$q.result=Join-Path $Output 'result.json'
$q|ConvertTo-Json -Depth 95|Set-Content -LiteralPath (Join-Path $Output 'extended.request.json') -Encoding utf8
