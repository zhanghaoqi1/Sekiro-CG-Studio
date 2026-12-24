param([Parameter(Mandatory=$true)][string]$Request)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);$OutputEncoding=[Console]::OutputEncoding
if(Get-Variable PSStyle -ErrorAction SilentlyContinue){$PSStyle.OutputRendering='PlainText'}
$q=Get-Content -LiteralPath $Request -Raw -Encoding utf8|ConvertFrom-Json
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class CgNativeDll { [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] public static extern bool SetDllDirectory(string p); }'
[CgNativeDll]::SetDllDirectory([string]$q.gameDirectory)|Out-Null
Add-Type -LiteralPath $q.soulsDll
function WriteResult($r){$r|ConvertTo-Json -Depth 95 -Compress|Set-Content -LiteralPath $q.result -Encoding utf8}
if($q.action -eq 'captionWrite'){. (Join-Path $PSScriptRoot 'captions.ps1');exit 0}
if($q.action -eq 'bundleRead'){
 $b=[SoulsFormats.BND4]::Read([string]$q.source);$rows=@();$i=0
 [IO.Directory]::CreateDirectory([string]$q.cache)|Out-Null
 foreach($f in $b.Files){
  $ext=if($f.Name -match '\.mqb$'){'.mqb'}elseif($f.Name -match '\.hkx$'){'.hkx'}else{'.bin'}
  $target=Join-Path $q.cache ($i.ToString('D4')+$ext);[IO.File]::WriteAllBytes($target,$f.Bytes)
  $rows+=@{id=$f.ID;name=$f.Name;path=$target;bytes=$f.Bytes.Length}
  if($ext -eq '.mqb'){$m=[SoulsFormats.MQB]::Read($f.Bytes);$mqb=$m}
  $i++
 }
 if($null -eq $mqb){throw '封包没有 MQB'}
 $mqbPath=Join-Path $q.cache 'native.mqb.json';$mqb|ConvertTo-Json -Depth 95 -Compress|Set-Content -LiteralPath $mqbPath -Encoding utf8
 WriteResult @{files=$rows;mqb=$mqbPath;name=$mqb.Name;fps=$mqb.Framerate;cuts=@($mqb.Cuts|ForEach-Object {@{name=$_.Name;duration=$_.Duration}})}
}elseif($q.action -eq 'makeTemplates'){
 [IO.Directory]::CreateDirectory([string]$q.output)|Out-Null
 $b=[SoulsFormats.BND4]::Read([string]$q.source);$me=$b.Files|Where-Object Name -Match '\.mqb$'|Select-Object -First 1;$bf=$b.Files|Where-Object Name -Match '\.hkx$'|Select-Object -First 1;$m=[SoulsFormats.MQB]::Read($me.Bytes);$first=$m.Cuts[0];$m.Cuts.Clear();$m.Cuts.Add($first);$oldName=$m.Name;$m.Name='s00_00_0000'
 $temp=Join-Path $q.output 'base.mqb';$m.Write($temp);$me.Bytes=[IO.File]::ReadAllBytes($temp);$me.Name=$me.Name.Replace($oldName,$m.Name);$me.ID=100000000;$bf.Bytes=[IO.File]::ReadAllBytes([string]$q.schema);$bf.ID=100000;$bf.Name=$bf.Name.Replace($oldName,$m.Name);$b.Files.Clear();$b.Files.Add($me);$b.Files.Add($bf);$b.Write((Join-Path $q.output 'base.cutscenebnd.dcx'))
 $raw=[IO.File]::ReadAllBytes([string]$q.eventTemplate);$events=[SoulsFormats.MQB]::Read($raw);$events.Name='CGStudio_EventTemplates';$events.Cuts.Clear();$events.Resources.Clear();$source=[SoulsFormats.MQB]::Read($raw);$cut=$source.Cuts[0];$cut.Timelines.Clear();$events.Cuts.Add($cut)
 foreach($field in @('seId','sfxId')){
  $source=[SoulsFormats.MQB]::Read($raw);$found=$false
  foreach($sc in $source.Cuts){foreach($tl in $sc.Timelines){foreach($d in $tl.Dispositions){if(@($d.CustomData|Where-Object Name -CEQ $field).Count -gt 0){$r=$source.Resources[$d.ResourceIndex];$r.ParentIndex=-1;$d.ResourceIndex=$events.Resources.Count;$events.Resources.Add($r);$tl.Dispositions.Clear();$tl.Dispositions.Add($d);$d.Unk08=$cut.Timelines.Count;$d.Unk28=-1;$cut.Timelines.Add($tl);$found=$true;break}};if($found){break}};if($found){break}}
  if(-not $found){throw ('缺少词条模板：'+$field)}
 }
 $eventFile=Join-Path $q.output 'events.mqb';$events.Write($eventFile);WriteResult @{passed=$true;events=$eventFile;template=(Join-Path $q.output 'base.cutscenebnd.dcx')}
}elseif($q.action -eq 'bundleWrite'){
 $b=[SoulsFormats.BND4]::Read([string]$q.source);$me=$b.Files|Where-Object Name -Match '\.mqb$'|Select-Object -First 1;$raw=$me.Bytes
 $m=[SoulsFormats.MQB]::Read($raw);$m.Name=[string]$q.name;$m.Framerate=[int]$q.fps;$m.Cuts.Clear();$preserveOriginal=[bool]$q.importedSource;if(-not $preserveOriginal){$m.Resources.Clear()};$maxID=([SoulsFormats.MQB]::Read($raw)).Cuts.Timelines.Dispositions.ID|Measure-Object -Maximum
 $id=1+[int]$maxID.Maximum;$cutNumber=0;$usedSourceCuts=@{};$usedIds=@{}
 $eventRaw=[IO.File]::ReadAllBytes([string]$q.eventTemplate)
 function SetDispositionID($d){if($usedIds.ContainsKey([int]$d.ID)){$d.ID=$script:id;$script:id++};$usedIds[[int]$d.ID]=$true}
 function CloneRes([int]$ri){
  if($resourceMap.ContainsKey($ri)){return [int]$resourceMap[$ri]}
  if($preserveOriginal -and -not $duplicateSource){$resourceMap[$ri]=$ri;$m.Resources[$ri]=$t.Resources[$ri];return $ri}
  $copy=$t.Resources[$ri];$oldParent=$copy.ParentIndex;$index=$m.Resources.Count;$resourceMap[$ri]=$index;$m.Resources.Add($copy)
  if($oldParent -ge 0){$copy.ParentIndex=[int](CloneRes $oldParent)}
  return [int]$index
 }
 function ApplyCueOverrides($d,$event){
  if($null -eq $event.nativeOverrides){return}
  $changes=@()
  foreach($entry in $event.nativeOverrides.PSObject.Properties){
   if($entry.Name -cin @('seId','seType','sfxId','sfxID','effectId','fxId','dmypolyId','slotNo')){throw ('请使用常用参数修改：'+$entry.Name)}
   $params=@($d.CustomData|Where-Object Name -CEQ $entry.Name);if($params.Count -ne 1){throw ('原生高级字段不存在或不唯一：'+$entry.Name)}
   $param=$params[0];$type=$param.Value.GetType();$code=[Type]::GetTypeCode($type);$value=$entry.Value
   if($code -eq [TypeCode]::Boolean){if($value -isnot [bool]){throw ('原生布尔字段类型错误：'+$entry.Name)}}
   elseif($code -eq [TypeCode]::String){if($value -isnot [string] -or $value.Contains([char]0)){throw ('原生文本字段类型错误：'+$entry.Name)}}
   elseif($code -in @([TypeCode]::Byte,[TypeCode]::SByte,[TypeCode]::Int16,[TypeCode]::UInt16,[TypeCode]::Int32,[TypeCode]::UInt32,[TypeCode]::Int64,[TypeCode]::UInt64,[TypeCode]::Single,[TypeCode]::Double,[TypeCode]::Decimal)){
    if($null -eq $value -or $value -is [bool] -or $value -is [string] -or [double]::IsNaN([double]$value) -or [double]::IsInfinity([double]$value)){throw ('原生数值字段类型错误：'+$entry.Name)}
    if($code -notin @([TypeCode]::Single,[TypeCode]::Double,[TypeCode]::Decimal) -and [Math]::Truncate([double]$value) -ne [double]$value){throw ('原生整数字段不能写入小数：'+$entry.Name)}
   }else{throw ('暂不支持编辑此原生字段类型：'+$entry.Name)}
   $converted=[Convert]::ChangeType($value,$type)
   if($code -in @([TypeCode]::Single,[TypeCode]::Double) -and ([double]::IsInfinity([double]$converted) -or [double]::IsNaN([double]$converted))){throw ('原生数值超出范围：'+$entry.Name)}
   $changes+=@{param=$param;value=$converted}
  }
  foreach($change in $changes){$change.param.Value=$change.value}
 }
 function CueFieldsMatch($d,$expected){
  if($null -eq $expected){return $false}
  if(@($expected.PSObject.Properties).Count -ne $d.CustomData.Count){return $false}
  foreach($param in $d.CustomData){
   $entry=@($expected.PSObject.Properties|Where-Object Name -CEQ $param.Name)
   if($entry.Count -ne 1 -or (ConvertTo-Json -InputObject $entry[0].Value -Compress -Depth 30) -cne (ConvertTo-Json -InputObject $param.Value -Compress -Depth 30)){return $false}
  }
  return $true
 }
 function CloneCueResource($source,[int]$ri,$seen){
  if($ri -lt 0 -or $ri -ge $source.Resources.Count){throw '原生词条资源引用越界'}
  if($seen.ContainsKey($ri)){if($seen[$ri] -lt 0){throw '原生词条资源父级存在循环'};return [int]$seen[$ri]}
  $seen[$ri]=-1;$res=$source.Resources[$ri];$parent=$res.ParentIndex
  if($parent -ge 0){$res.ParentIndex=[int](CloneCueResource $source $parent $seen)}
  $index=$m.Resources.Count;$m.Resources.Add($res);$seen[$ri]=$index;return $index
 }
 foreach($row in $q.cuts){
  $t=[SoulsFormats.MQB]::Read($raw);$sourceIndex=[int]$row.nativeCutIndex;if($sourceIndex -lt 0 -or $sourceIndex -ge $t.Cuts.Count){throw '分镜来源索引失效，未使用其他分镜替代'};$freshCut=[bool]$row.freshCut;$duplicateSource=$freshCut -or $usedSourceCuts.ContainsKey($sourceIndex);$usedSourceCuts[$sourceIndex]=$true;$c=$t.Cuts[$sourceIndex];$resourceMap=@{};$oldDuration=$c.Duration;$c.Name=[string]$row.name;$c.Duration=[int]$row.duration
  $driver=-1;$offsetLocal=-1;$actorLocal=@{};$actorTemplate=-1;$dofList=@();$nativeRecords=@();$handledEvents=@{}
  for($ti=0;$ti -lt $c.Timelines.Count;$ti++){
   $tl=$c.Timelines[$ti]
   for($di=$tl.Dispositions.Count-1;$di -ge 0;$di--){
    $d=$tl.Dispositions[$di];$originalRi=$d.ResourceIndex;$r=$t.Resources[$originalRi]
    $nativeFade=($r.Unk48 -in @(15,16) -and @($d.CustomData|Where-Object Name -CEQ 'fadeCol').Count -gt 0) -or ($r.Unk48 -eq 17 -and @($d.CustomData|Where-Object Name -CIn @('beginFadeCol','endFadeCol')).Count -eq 2)
    if($nativeFade -and ($null -ne $row.fadeSegments -or $freshCut)){$tl.Dispositions.RemoveAt($di);continue}
    # Fresh cuts reuse format scaffolding only; source scene entries are not content.
    # Keep timeline slots stable because native Unk28 parenting uses local indices.
    if($r.Unk48 -eq 187 -and ($freshCut -or ($d.Unk28 -ge 0 -and $d.Unk28 -lt $ti -and !$c.Timelines[$d.Unk28].Dispositions.Count))){$tl.Dispositions.RemoveAt($di);continue}
    $environmentSelector=@($d.CustomData|Where-Object Name -CMatch '^begin.+Bank$').Count -gt 0
    if($freshCut -and -not ($environmentSelector -or $r.Unk48 -in @(3,245,265,266) -or ($r.Unk48 -eq 1 -and $r.Name -match '^[cd]\d+'))){$tl.Dispositions.RemoveAt($di);continue}
    # Imported records keep their original resource, transforms and unknown typed fields.
    if(@($d.CustomData|Where-Object {$_.Name -cin @('seId','sfxId','sfxID','effectId','fxId')}).Count -gt 0){
     $same=@($row.events|Where-Object {$null -ne $_.native -and $_.native.timeline -eq $ti -and $_.native.disposition -eq $di -and -not $_.native.detached -and (CueFieldsMatch $d $_.native.fields)})
     if($same.Count -eq 0){$tl.Dispositions.RemoveAt($di);continue}
     if($same.Count -ne 1){throw '原生声音或特效词条身份不唯一'}
     $nativeRecords+=@{d=$d;event=$same[0]};$handledEvents[[string]$same[0].id]=$true
    }
    if($r.Unk48 -eq 266){$driver=$ti;$r.Path='N:\NTC\data\Model\cutscene\scn\'+$q.name+'\'+$row.name+'\hkx\a0000.HKT'}
    if($r.Unk48 -eq 265){$offsetLocal=$ti;foreach($x in $d.Transforms){$x.Translation=[Numerics.Vector3]::new($row.anchor[0],$row.anchor[1],$row.anchor[2])}}
    # Scene objects already have native timelines. They cannot be cloned as characters.
    if($r.Unk48 -eq 1 -and $r.Name -match '^o\d+'){$actorLocal[[string]$r.Name]=$ti}
    if($r.Unk48 -eq 1 -and $r.Name -match '^[cd]\d+'){
     if($actorTemplate -lt 0 -and $r.Name -match '^c\d+'){$actorTemplate=$ti}
     $wanted=@($row.actors|Where-Object name -CEQ $r.Name)
     if($wanted.Count -eq 0){$tl.Dispositions.RemoveAt($di);continue}
     $actorLocal[[string]$r.Name]=$ti
    }
    $d.ResourceIndex=[int](CloneRes $originalRi);SetDispositionID $d;$d.Unk08=$ti
    if($nativeFade){}elseif($d.StartFrame -eq 0 -and $d.Duration -ge $oldDuration){$d.Duration=[int]$row.duration+1;$d.Unk18=$d.Duration+1;$d.Unk1C=$d.Duration+1}
    elseif($oldDuration -gt 0){$ratio=$row.duration/$oldDuration;$d.StartFrame=[int][Math]::Round($d.StartFrame*$ratio);$d.Duration=[int][Math]::Max(1,[Math]::Round($d.Duration*$ratio))}
    if($r.Unk48 -eq 245){$dofList+=,$d}
   }
  }
  if($driver -lt 0 -or $offsetLocal -lt 0 ){throw '模板缺少 HKX 驱动或世界原点'}
  foreach($actor in $row.actors){
   if($actorLocal.ContainsKey([string]$actor.name)){continue}
   if($actorTemplate -lt 0){throw ('分镜 '+$row.name+' 缺少添加角色所需的模板：'+$actor.name)}
   $fresh=[SoulsFormats.MQB]::Read($raw);$tl=$fresh.Cuts[$sourceIndex].Timelines[$actorTemplate];$d=$tl.Dispositions[0];$r=$fresh.Resources[$d.ResourceIndex];$r.Name=[string]$actor.name
   $driverDisp=$c.Timelines[$driver].Dispositions[0];$r.ParentIndex=$driverDisp.ResourceIndex;$d.ResourceIndex=$m.Resources.Count;$m.Resources.Add($r)
   $d.ID=$id++;$usedIds[[int]$d.ID]=$true;$d.Unk08=$c.Timelines.Count;$d.Unk28=$driver;$d.StartFrame=0;$d.Duration=[int]$row.duration+1;$d.Unk18=$d.Duration+1;$d.Unk1C=$d.Duration+1
   $d.Transforms.Clear();$xf=[SoulsFormats.MQB+Transform]::new();$xf.Frame=0;$xf.Scale=[Numerics.Vector3]::One;$d.Transforms.Add($xf)
   $actorLocal[[string]$actor.name]=$c.Timelines.Count;$c.Timelines.Add($tl)
  }
  foreach($actor in $row.actors){if($null -eq $actor.modelMasks){continue};if($actor.modelMasks.Count -ne 32){throw '角色 Mask 必须包含 32 个开关'};$tl=$c.Timelines[[int]$actorLocal[[string]$actor.name]]
   for($mi=0;$mi -lt 32;$mi++){$value=$actor.modelMasks[$mi];if($value -isnot [bool]){throw '角色 Mask 必须为布尔值'};$field=@($tl.CustomData|Where-Object Name -CEQ ('dispMask'+$mi));if($field.Count -ne 1){throw ('角色时间轴缺少原生 Mask 字段 dispMask'+$mi)};$field[0].Value=[Convert]::ChangeType([int]$value,$field[0].Value.GetType());$field[0].Sequences.Clear()}
  }
  foreach($d in $dofList){
   $helper=$false
   if($d.Unk28 -ge 0 -and $d.Unk28 -lt $c.Timelines.Count){$parent=$c.Timelines[$d.Unk28].Dispositions;if($parent.Count -gt 0){$helper=$m.Resources[$parent[0].ResourceIndex].Name -match '^d\d+'}}
   $d.Transforms.Clear();$fi=0
   if($helper){$xf=[SoulsFormats.MQB+Transform]::new();$xf.Scale=[Numerics.Vector3]::One;$d.Transforms.Add($xf)}else{
    $d.Unk28=$offsetLocal
    foreach($point in $row.focus){$xf=[SoulsFormats.MQB+Transform]::new();$xf.Frame=$fi++;$xf.Translation=[Numerics.Vector3]::new($point[0],$point[1],$point[2]);$xf.Scale=[Numerics.Vector3]::One;$d.Transforms.Add($xf)}
   }
  }
  foreach($record in $nativeRecords){
   $d=$record.d;$event=$record.event;$d.StartFrame=[int]$event.start
   if($d.Duration -ne [int]$event.duration){$d.Duration=[int]$event.duration;$d.Unk18=$d.Duration+1;$d.Unk1C=$d.Duration+1}
   $owner=@($row.actors|Where-Object id -CEQ $event.owner)
   if($owner.Count -eq 1){$d.Unk28=[int]$actorLocal[[string]$owner[0].name]}
   elseif($d.Unk28 -ge 0 -and $d.Unk28 -lt $c.Timelines.Count){$pd=$c.Timelines[$d.Unk28].Dispositions;if($pd.Count -gt 0 -and $m.Resources[$pd[0].ResourceIndex].Name -match '^c\d+'){$d.Unk28=$offsetLocal}}
   foreach($param in $d.CustomData){
    $known=$true;$value=switch -CaseSensitive ($param.Name){'seId'{$event.resourceId};'seType'{$event.soundType};'sfxId'{$event.resourceId};'sfxID'{$event.resourceId};'effectId'{$event.resourceId};'fxId'{$event.resourceId};'dmypolyId'{$event.dummy};'slotNo'{$event.slot};default{$known=$false}}
    if($known){$param.Value=[Convert]::ChangeType($value,$param.Value.GetType())}
   }
   ApplyCueOverrides $d $event
  }
  foreach($event in $row.events){
   if($handledEvents.ContainsKey([string]$event.id)){continue}
   if($event.continuousBgm -and $event.soundType -eq 6){
    if($event.kind -ne 'sound' -or $event.soundType -ne 6){throw '全片配乐类型错误'}
    $bb=[SoulsFormats.BND4]::Read([string]$q.fadeTemplate)
    $bm=[SoulsFormats.MQB]::Read(@($bb.Files|Where-Object Name -Match '\.mqb$')[0].Bytes)
    $bt=$null
    foreach($bc in $bm.Cuts){foreach($lane in $bc.Timelines){foreach($item in $lane.Dispositions){
     if($bm.Resources[$item.ResourceIndex].Unk48 -eq 141 -and @($item.CustomData|Where-Object {$_.Name -ceq 'requestCommand' -and $_.Value -eq 0}).Count){
      $bt=$lane;$bd=$item;break
     }
    };if($bt){break}};if($bt){break}}
    if(!$bt){throw '缺少 BgmPlayStop 原生播放模板'}
    $br=$bm.Resources[$bd.ResourceIndex];$br.ParentIndex=-1;$br.Name='BgmPlayStop_'+$id
    $bd.ResourceIndex=$m.Resources.Count;$m.Resources.Add($br)
    $bt.Dispositions.Clear();$bt.Dispositions.Add($bd)
    $bd.ID=$id++;$usedIds[[int]$bd.ID]=$true;$bd.Unk08=$c.Timelines.Count;$bd.Unk28=$offsetLocal
    $bd.StartFrame=[int]$event.start;$bd.Duration=[int]$row.duration-$bd.StartFrame+1
    foreach($param in $bd.CustomData){
     if($param.Name -ceq 'soundType'){$param.Value=[Convert]::ChangeType(6,$param.Value.GetType())}
     if($param.Name -ceq 'soundId'){$param.Value=[Convert]::ChangeType($event.resourceId,$param.Value.GetType())}
    }
    $c.Timelines.Add($bt);continue
   }
   $field=if($event.kind -eq 'sound'){'seId'}elseif($event.kind -eq 'fx'){'sfxId'}else{throw '未知词条类型'};$template=$null
   if($event.kind -eq 'fx' -and $event.native){$alias=@($event.native.fields.PSObject.Properties|Where-Object {$_.Name -cin @('sfxId','sfxID','effectId','fxId')});if($alias.Count -eq 1){$field=$alias[0].Name}}
   if($null -ne $event.native){
    $capsule=$event.native.template
    if($null -eq $capsule -or -not $capsule.dataPath){throw ('分镜 '+$row.name+' 的'+$event.kind+'词条 '+$event.resourceId+' 缺少原生来源快照，请恢复原词条的 MQB 来源；已保留工程，未忽略附加参数。')}
    $bytes=[IO.File]::ReadAllBytes([string]$capsule.dataPath)
    if($capsule.dataHash -and [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant() -cne $capsule.dataHash){throw '原生词条来源快照校验失败，文件已被修改'}
    $et=[SoulsFormats.MQB]::Read($bytes)
    $ci=[int]$capsule.cutIndex;$ti=[int]$capsule.timeline;$di=[int]$capsule.disposition
    if($ci -lt 0 -or $ci -ge $et.Cuts.Count -or $ti -lt 0 -or $ti -ge $et.Cuts[$ci].Timelines.Count -or $di -lt 0 -or $di -ge $et.Cuts[$ci].Timelines[$ti].Dispositions.Count){throw '原生词条来源快照的分镜或条目编号无效'}
    $etl=$et.Cuts[$ci].Timelines[$ti];$ed=$etl.Dispositions[$di]
    if(-not (CueFieldsMatch $ed $event.native.fields) -or @($ed.CustomData|Where-Object Name -CEQ $field).Count -ne 1){throw '原生词条来源内容与记录不匹配，未生成错误事件'}
    $template=@{tl=$etl;d=$ed;r=$et.Resources[$ed.ResourceIndex]};$resourceIndex=[int](CloneCueResource $et $ed.ResourceIndex @{})
   }else{
    $et=[SoulsFormats.MQB]::Read($eventRaw)
    foreach($ec in $et.Cuts){foreach($etl in $ec.Timelines){foreach($ed in $etl.Dispositions){if(@($ed.CustomData|Where-Object Name -CEQ $field).Count -gt 0){$template=@{tl=$etl;d=$ed;r=$et.Resources[$ed.ResourceIndex]};break}};if($null -ne $template){break}};if($null -ne $template){break}}
    if($null -eq $template){throw ('模板没有原生词条：'+$field)}
    $resourceIndex=$m.Resources.Count;$template.r.ParentIndex=-1;$m.Resources.Add($template.r)
   }
   $tl=$template.tl;$d=$template.d;$r=$template.r;$tl.Dispositions.Clear();$tl.Dispositions.Add($d);$r.Name='CGStudio_'+$event.kind+'_'+$id;$d.ResourceIndex=$resourceIndex
   $owner=@($row.actors|Where-Object id -CEQ $event.owner);$parentLocal=$offsetLocal
   if($owner.Count -gt 0){$parentLocal=[int]$actorLocal[[string]$owner[0].name]}
   $d.ID=$id++;$usedIds[[int]$d.ID]=$true;$d.Unk08=$c.Timelines.Count;$d.Unk28=$parentLocal;$d.StartFrame=[int]$event.start;$d.Duration=[Math]::Min([int]$event.duration,[int]$row.duration-[int]$event.start);$d.Unk18=$d.Duration+1;$d.Unk1C=$d.Duration+1
   foreach($param in $d.CustomData){
    $known=$true;$value=switch -CaseSensitive ($param.Name){'seId'{$event.resourceId};'seType'{$event.soundType};'sfxId'{$event.resourceId};'sfxID'{$event.resourceId};'effectId'{$event.resourceId};'fxId'{$event.resourceId};'dmypolyId'{$event.dummy};'slotNo'{$event.slot};default{$known=$false}}
    if($known){$param.Value=[Convert]::ChangeType($value,$param.Value.GetType())}
   }
   ApplyCueOverrides $d $event
   $c.Timelines.Add($tl)
  }
  foreach($fade in $row.fadeSegments){
   $fb=[SoulsFormats.BND4]::Read([string]$q.fadeTemplate);$fm=[SoulsFormats.MQB]::Read(@($fb.Files|Where-Object Name -Match '\.mqb$')[0].Bytes);$kind=if($fade.kind -ceq 'in'){15}elseif($fade.kind -ceq 'out'){16}elseif($fade.kind -ceq 'hold'){17}else{throw '淡变类型无效'};$found=$false
   foreach($fc in $fm.Cuts){foreach($ft in $fc.Timelines){foreach($fd in $ft.Dispositions){$fr=$fm.Resources[$fd.ResourceIndex];if($fr.Unk48 -eq $kind -and (($kind -eq 17 -and @($fd.CustomData|Where-Object {$_.Name -cin @('beginFadeCol','endFadeCol') -and $_.Value -eq 4278190080}).Count -eq 2) -or ($kind -ne 17 -and @($fd.CustomData|Where-Object Name -CEQ 'fadeCol').Count -eq 1))){$found=$true;break}};if($found){break}};if($found){break}}
   if(-not $found){throw '原生模板中未找到淡入淡出词条'}
   $fr.ParentIndex=-1;$fd.ResourceIndex=$m.Resources.Count;$m.Resources.Add($fr);$fd.ID=$id++;$usedIds[[int]$fd.ID]=$true;$fd.Unk08=$c.Timelines.Count;$fd.Unk28=-1;$fd.StartFrame=[int]$fade.start;$fd.Duration=[int]$fade.duration
   foreach($f in $fd.CustomData){
    if($kind -eq 17 -and $f.Name -cin @('beginFadeCol','endFadeCol')){$value=4278190080}
    elseif($kind -ne 17 -and $f.Name -ceq 'fadeCol'){$value=0}
    else{throw '淡变模板包含未知字段'}
    $f.Value=[Convert]::ChangeType($value,$f.Value.GetType());$f.Sequences.Clear()
   }
   # Retain the native identity transform and timing metadata from the template.
   $ft.Dispositions.Clear();$ft.Dispositions.Add($fd);$c.Timelines.Add($ft)
  }
  # DrawingAlpha, as used by s11_02_0100 cut0090. Parent indices are local.
  foreach($actor in $row.actors){
   if($null -eq $actor.alphaRows){continue}
   if(-not $actorLocal.ContainsKey([string]$actor.name)){throw '透明度未找到角色时间轴'}
   $alphaParent=[int]$actorLocal[[string]$actor.name]
   foreach($lane in $c.Timelines){
    for($ai=$lane.Dispositions.Count-1;$ai -ge 0;$ai--){
     $ad=$lane.Dispositions[$ai]
     if($ad.Unk28 -eq $alphaParent -and $m.Resources[$ad.ResourceIndex].Unk48 -eq 167){$lane.Dispositions.RemoveAt($ai)}
    }
   }
   $lane=[SoulsFormats.MQB+Timeline]::new();$lane.Unk10=4
   foreach($seg in $actor.alphaRows){
    $ar=[SoulsFormats.MQB+Resource]::new();$ar.Name='DrawingAlpha_'+$id;$ar.ParentIndex=-1;$ar.Path='';$ar.Unk48=167
    $ad=[SoulsFormats.MQB+Disposition]::new();$ad.ID=$id++;$usedIds[[int]$ad.ID]=$true
    $ad.ResourceIndex=$m.Resources.Count;$m.Resources.Add($ar);$ad.Unk08=$c.Timelines.Count;$ad.Unk28=$alphaParent
    $ad.StartFrame=[int]$seg[0];$ad.Duration=[int]$seg[1];$ad.Unk18=101;$ad.Unk1C=101
    foreach($j in 0,1){
     $af=[SoulsFormats.MQB+CustomData]::new();$af.Name=@('beginAlpha','endAlpha')[$j];$af.Type='Byte';$af.Value=[byte]$seg[($j+2)];$ad.CustomData.Add($af)
    }
    $ax=[SoulsFormats.MQB+Transform]::new();$ax.Scale=[Numerics.Vector3]::One;$ad.Transforms.Add($ax)
    $lane.Dispositions.Add($ad)
   }
   $c.Timelines.Add($lane)
  }
  $m.Cuts.Add($c);$cutNumber++
 }
 # Keep the entire imported resource table: deleting/replacing a cut must not
 # compact unknown resource indices. Validate the retained dependency graph instead
 # of requiring every source cut to appear (duplicates are legitimate edits).
 foreach($cc in $m.Cuts){foreach($tl in $cc.Timelines){foreach($d in $tl.Dispositions){
  $ri=[int]$d.ResourceIndex;$seen=@{}
  while($ri -ge 0){if($ri -ge $m.Resources.Count){throw '保留分镜的资源父级越界'};if($seen.ContainsKey($ri)){throw '保留分镜的资源父级循环'};$seen[$ri]=$true;$ri=[int]$m.Resources[$ri].ParentIndex}
  $resource=$m.Resources[$d.ResourceIndex]
  if($resource.Unk48 -eq 266 -and $resource.Path -notlike ('*\'+$cc.Name+'\hkx\a0000.HKT')){throw ('分镜 HKX 驱动未独立绑定：'+$cc.Name)}
 }}}

 $mqbPath=Join-Path $q.output ($q.name+'.mqb');$m.Write($mqbPath);$mqbCheck=[SoulsFormats.MQB]::Read($mqbPath)
 if($mqbCheck.Cuts.Count -ne $q.cuts.Count){throw 'MQB 分镜回读数量不一致'}
 foreach($cc in $mqbCheck.Cuts){
  for($ti=0;$ti -lt $cc.Timelines.Count;$ti++){foreach($d in $cc.Timelines[$ti].Dispositions){if($d.ResourceIndex -lt 0 -or $d.ResourceIndex -ge $mqbCheck.Resources.Count){throw '资源引用越界'};if($d.Unk28 -lt -1 -or $d.Unk28 -ge $cc.Timelines.Count){throw '分镜局部父级越界'}}}
 }
 $sourceMqb=[SoulsFormats.MQB]::Read($raw);$oldName=$sourceMqb.Name;$managedNames=@{}
 foreach($entry in $b.Files){if($entry.Name -match '[\\/]([^\\/]+)[\\/]a0000\.hkx$' -and @($sourceMqb.Cuts.Name) -ccontains $Matches[1]){$managedNames[$entry.Name]=$true}}
 $extras=@($b.Files|Where-Object {$_ -ne $me -and -not $managedNames.ContainsKey($_.Name)})
 foreach($extra in $extras){if($extra.ID -eq 100000000 -or ($extra.ID -ge 100000 -and $extra.ID -le $q.cuts.Count*100000 -and $extra.ID%100000 -eq 0)){throw ('额外文件 ID 与新分镜冲突，未生成封包：'+$extra.Name)}}
 $me.Name=$me.Name.Replace($oldName,[string]$q.name);$me.ID=100000000;$me.Bytes=[IO.File]::ReadAllBytes($mqbPath);$b.Files.Clear();$b.Files.Add($me);$index=0
 foreach($row in $q.cuts){$templateBinder=[SoulsFormats.BND4]::Read([string]$q.source);$bf=$templateBinder.Files|Where-Object Name -Match '\.hkx$'|Select-Object -First 1;if($null -eq $bf){throw '模板缺少原生 HKX 文件条目'};$bf.ID=(++$index)*100000;$bf.Name='N:\NTC\data\Model\cutscene\scn\'+$q.name+'\'+$row.name+'\a0000.hkx';$bf.Bytes=[IO.File]::ReadAllBytes([string]$row.hkx);$b.Files.Add($bf)}
 foreach($extra in $extras){if(@($b.Files|Where-Object Name -CEQ $extra.Name).Count -gt 0){throw ('额外文件名称与新产物冲突：'+$extra.Name)};$b.Files.Add($extra)}
 $packDir=Join-Path $q.output 'cutscene';[IO.Directory]::CreateDirectory($packDir)|Out-Null;$pack=Join-Path $packDir ($q.name+'.cutscenebnd.dcx');$b.Write($pack);$read=[SoulsFormats.BND4]::Read($pack)
 if($read.Files.Count -ne $q.cuts.Count+1+$extras.Count){throw '封包文件数量回读不一致'}
 for($i=0;$i -le $q.cuts.Count;$i++){$expected=if($i -eq 0){100000000}else{$i*100000};if($read.Files[$i].ID -ne $expected){throw '原生 BND 文件 ID 不正确'}}
 foreach($extra in $extras){$matches=@($read.Files|Where-Object {$_.ID -eq $extra.ID -and $_.Name -ceq $extra.Name});if($matches.Count -ne 1){throw '额外文件身份回读不一致'};$item=$matches[0];if($item.Flags -ne $extra.Flags -or [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($item.Bytes)) -cne [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($extra.Bytes))){throw ('额外文件内容发生变化：'+$extra.Name)}}
 $eventCount=@($mqbCheck.Cuts.Timelines.Dispositions|Where-Object {@($_.CustomData|Where-Object {$_.Name -in @('seId','sfxId')}).Count -gt 0}).Count
 WriteResult @{passed=$true;files=@($mqbPath,$pack);cuts=$mqbCheck.Cuts.Count;resources=$mqbCheck.Resources.Count;events=$eventCount;extraEntriesPreserved=$extras.Count;binderIdsVerified=$true;localParentsVerified=$true;gameTested=$false}
}else{throw ('尚未支持的原生操作：'+$q.action)}
