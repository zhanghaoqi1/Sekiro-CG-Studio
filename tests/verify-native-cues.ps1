param([string]$Request,[string]$Mqb,[string]$Report)
$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$q=Get-Content -LiteralPath $Request -Raw -Encoding utf8|ConvertFrom-Json;Add-Type -LiteralPath $q.soulsDll;$m=[SoulsFormats.MQB]::Read($Mqb);$checks=@()
for($ci=0;$ci -lt $q.cuts.Count;$ci++){
 foreach($e in $q.cuts[$ci].events){
  $field=if($e.kind -eq 'sound'){'seId'}else{(@($e.native.fields.PSObject.Properties|Where-Object {$_.Name -cin @('sfxId','sfxID','effectId','fxId')}))[0].Name}
  $matches=@($m.Cuts[$ci].Timelines.Dispositions|Where-Object {$_.StartFrame -eq $e.start -and @($_.CustomData|Where-Object {$_.Name -ceq $field -and $_.Value -eq $e.resourceId}).Count -eq 1})
  if($matches.Count -ne 1){throw ('导出词条缺失或重复：'+$e.resourceId)};$actual=$matches[0]
  if($actual.Duration -ne $e.duration){throw '持续帧不一致'}
  $cap=$e.native.template;$src=[SoulsFormats.MQB]::Read([string]$cap.dataPath);$original=$src.Cuts[$cap.cutIndex].Timelines[$cap.timeline].Dispositions[$cap.disposition]
  if(($actual.Transforms|ConvertTo-Json -Depth 50 -Compress) -cne ($original.Transforms|ConvertTo-Json -Depth 50 -Compress)){throw '原生变换数据未保留'}
  foreach($param in $original.CustomData){$found=@($actual.CustomData|Where-Object Name -CEQ $param.Name);if($found.Count -ne 1 -or $found[0].Value.GetType() -ne $param.Value.GetType()){throw '原生扩展参数类型未保留'};if($param.Name -eq 'futureMarker' -and $found[0].Value -ne 7331){throw '扩展参数数值未保留'}}
  if($m.Resources[$actual.ResourceIndex].Path -cne $src.Resources[$original.ResourceIndex].Path){throw '原生资源路径未保留'}
  $checks+=@{cut=$ci;id=$e.resourceId;start=$actual.StartFrame;duration=$actual.Duration;typedFieldsPreserved=$true;transformsPreserved=$true;pathPreserved=$true}
 }
}
@{passed=$true;events=$checks;gameTested=$false}|ConvertTo-Json -Depth 12|Set-Content -LiteralPath $Report -Encoding utf8
Write-Host ('完整原生数据回读通过：'+$checks.Count+' 个词条')
