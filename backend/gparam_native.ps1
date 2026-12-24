param([Parameter(Mandatory=$true)][string]$Request)
$ErrorActionPreference='Stop'
trap {[Console]::Error.WriteLine($_.Exception.ToString());[Console]::Error.WriteLine($_.ScriptStackTrace);exit 1}
$q=Get-Content -LiteralPath $Request -Raw -Encoding utf8|ConvertFrom-Json
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class CgGparamDll { [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] public static extern bool SetDllDirectory(string p); }'
[CgGparamDll]::SetDllDirectory([string]$q.gameDirectory)|Out-Null
Add-Type -LiteralPath $q.soulsDll
function Result($v){$v|ConvertTo-Json -Depth 60 -Compress|Set-Content -LiteralPath $q.result -Encoding utf8}
function Graph($v){return ($v|ConvertTo-Json -Depth 50 -Compress)}
function Typed($value,$original){
 $type=$original.GetType()
 if($type.Name -match '^Vector[234]$'){$v=[Activator]::CreateInstance($type);foreach($k in @('X','Y','Z','W')){if($null -ne $value.PSObject.Properties[$k]){$v.$k=[single]$value.$k;if([single]::IsNaN($v.$k) -or [single]::IsInfinity($v.$k)){throw 'GPARAM 向量溢出'}}};return $v}
 $v=[Convert]::ChangeType($value,$type);if($v -is [single] -and ([single]::IsNaN($v) -or [single]::IsInfinity($v))){throw 'GPARAM 浮点溢出'};return $v
}
$bytes=[Convert]::FromBase64String($q.snapshot.bytesBase64)
if([Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant() -cne $q.snapshot.sha256){throw 'GPARAM 快照哈希错误'}
$g=[SoulsFormats.GPARAM]::Read($bytes)
if($q.action -eq 'read'){
 $groups=@();foreach($group in $g.Groups){$selector=$q.selectors.PSObject.Properties[$group.Name2];if($null -eq $selector -or $group.Params.Count -eq 0){continue}
  $fields=@();for($pi=0;$pi -lt $group.Params.Count;$pi++){$p=$group.Params[$pi];$fields+=@{key=[string]$pi;name=$p.Name2;nativeName=$p.Name1;type=$p.Type.ToString()}}
  $profiles=@();foreach($id in @($group.Params[0].ValueIDs)){$values=[ordered]@{};$complete=$true;for($pi=0;$pi -lt $group.Params.Count;$pi++){$p=$group.Params[$pi];$i=$p.ValueIDs.IndexOf([int]$id);if($i -lt 0){$complete=$false;break};$values[[string]$pi]=$p.Values[$i]};if($complete){$profiles+=@{id=[int]$id;values=$values}}}
  if($profiles.Count){$groups+=@{key=$group.Name1;name=$group.Name2;selector=$selector.Value;fields=$fields;profiles=$profiles}}
 };Result @{groups=$groups};exit
}
if($q.action -ne 'export'){throw '未知 GPARAM 操作'}
# Start from the DOF export when supplied, so both adapters share one output snapshot.
if($q.source){$g=[SoulsFormats.GPARAM]::Read([string]$q.source)}
$before=Graph $g;$used=@{};foreach($id in $g.Groups.Params.ValueIDs){$used[[int]$id]=$true};$next=1000;$assigned=@()
foreach($row in $q.rows){
 if($row.referenceOnly){$assigned+=@{index=[int]$row.index;group=$row.group;selector=$row.selector;id=[int]$row.id;bank=[int]$row.bank;referenceOnly=$true};continue}
 $group=@($g.Groups|Where-Object Name1 -CEQ $row.group);if($group.Count -ne 1){throw '未知 GPARAM 分组'};$group=$group[0]
 $selector=$q.selectors.PSObject.Properties[$group.Name2];if($null -eq $selector -or $selector.Value -cne $row.selector){throw '不支持此 GPARAM 分组的 MQB 引用'}
 while($used.ContainsKey($next)){$next++};if($next -gt 32767){throw '没有可用的 GPARAM Int16 编号'};$id=$next;$used[$id]=$true;$next++
 if(@($row.values.PSObject.Properties).Count -ne $group.Params.Count){throw 'GPARAM 字段数量不同'}
 for($pi=0;$pi -lt $group.Params.Count;$pi++){$p=$group.Params[$pi];$i=$p.ValueIDs.IndexOf([int]$row.profileId);if($i -lt 0){throw '源 GPARAM 字段缺少编号'};$prop=$row.values.PSObject.Properties[[string]$pi];if($null -eq $prop){throw 'GPARAM 字段缺失'};$v=Typed $prop.Value $p.Values[$i];$p.ValueIDs.Add($id);$p.Values.Add($v);if($p.TimeOfDay.Count){$p.TimeOfDay.Add($p.TimeOfDay[$i])}}
 $gi=$g.Groups.IndexOf($group);$u=@($g.Unk3s|Where-Object GroupIndex -eq $gi);if($u.Count -ne 1){throw 'GPARAM 分组索引不完整'};$u[0].ValueIDs.Add($id)
 $item=@{index=[int]$row.index;group=$row.group;selector=$row.selector;id=$id}
 if($row.actor){$item.actor=$row.actor;$item.start=$row.start;$item.duration=$row.duration}
 $assigned+=$item
}
$folder=Join-Path $q.output 'param/drawparam';[IO.Directory]::CreateDirectory($folder)|Out-Null;$target=Join-Path $folder ($q.name+'.gparam.dcx')
if($assigned.Count){$g.Write($target)}elseif(-not $q.source){[IO.File]::WriteAllBytes($target,$bytes)}
$check=[SoulsFormats.GPARAM]::Read($target);$normal=[SoulsFormats.GPARAM]::Read($target)
$requestIndex=-1;foreach($row in $assigned){$requestIndex++;if($row.referenceOnly){continue};$group=@($normal.Groups|Where-Object Name1 -CEQ $row.group)[0];$read=@($check.Groups|Where-Object Name1 -CEQ $row.group)[0];$requestRow=$q.rows[$requestIndex]
 for($pi=0;$pi -lt $group.Params.Count;$pi++){$p=$group.Params[$pi];$i=$p.ValueIDs.IndexOf([int]$row.id);if($i -lt 0){throw 'GPARAM 新编号回读失败'};$ri=$read.Params[$pi].ValueIDs.IndexOf([int]$row.id);if((Graph $read.Params[$pi].Values[$ri]) -cne (Graph (Typed $requestRow.values.PSObject.Properties[[string]$pi].Value $read.Params[$pi].Values[$ri]))){throw 'GPARAM 新数值回读不同'};$p.ValueIDs.RemoveAt($i);$p.Values.RemoveAt($i);if($p.TimeOfDay.Count -gt $i){$p.TimeOfDay.RemoveAt($i)}}
 $gi=$normal.Groups.IndexOf($group);foreach($u in $normal.Unk3s|Where-Object GroupIndex -eq $gi){$null=$u.ValueIDs.Remove([int]$row.id)}
}
if($before -cne (Graph $normal)){throw 'GPARAM 原始组、字段、时间或未知数据发生改变'}
if($assigned.Count -and !$q.standalone){
 $pack=Join-Path $q.output ('cutscene/'+$q.name+'.cutscenebnd.dcx');$b=[SoulsFormats.BND4]::Read($pack);$me=@($b.Files|Where-Object Name -Match '\.mqb$')[0];$m=[SoulsFormats.MQB]::Read($me.Bytes);$mqbBefore=Graph $m
 $changes=@();$originalResources=$m.Resources.Count;$originalTimelines=@($m.Cuts|ForEach-Object {$_.Timelines.Count})
 foreach($row in $assigned){if($row.actor){continue};$cut=$m.Cuts[$row.index];$hasStart=$false;$sel=$row.selector
  if(-not @($cut.Timelines.Dispositions|Where-Object {$_.StartFrame -eq 0 -and $m.Resources[$_.ResourceIndex].Unk48 -ne 187 -and @($_.CustomData|Where-Object Name -CEQ ('begin'+$sel+'Id')).Count}).Count){
   $template=[SoulsFormats.BND4]::Read([string]$q.templateBundle);$tm=[SoulsFormats.MQB]::Read(@($template.Files|Where-Object Name -Match '\.mqb$')[0].Bytes);$found=$false
   foreach($tc in $tm.Cuts){foreach($tt in $tc.Timelines){foreach($td in $tt.Dispositions){if($tm.Resources[$td.ResourceIndex].Unk48 -ne 187 -and @($td.CustomData|Where-Object Name -CEQ ('begin'+$sel+'Id')).Count){$newTimeline=$tt;$newDisp=$td;$newResource=$tm.Resources[$td.ResourceIndex];$found=$true;break}};if($found){break}};if($found){break}}
   if(-not $found){throw ('模板缺少原生参数选择器 '+$sel)}
   $newResource.ParentIndex=-1;$newResource.Name='CG Studio Native Environment';$newDisp.ResourceIndex=$m.Resources.Count;$m.Resources.Add($newResource)
   $newDisp.ID=1+[int](($m.Cuts.Timelines.Dispositions.ID|Measure-Object -Maximum).Maximum);$newDisp.Unk08=$cut.Timelines.Count;$newDisp.Unk28=-1;$newDisp.StartFrame=0;$newDisp.Duration=$cut.Duration+1;$newDisp.Unk18=$newDisp.Duration+1;$newDisp.Unk1C=$newDisp.Duration+1
   foreach($f in $newDisp.CustomData){if($f.Name -cin @('forChr','forObj','forMap')){$f.Value=$true;continue};if($f.Name -cnotmatch '^(begin|end).*(Id|Bank)$'){throw ('场景参数模板含未知字段 '+$f.Name)};$f.Value=[Convert]::ChangeType(-1,$f.Value.GetType());$f.Sequences.Clear()}
   $newDisp.Transforms.Clear();$newTimeline.Dispositions.Clear();$newTimeline.Dispositions.Add($newDisp);$cut.Timelines.Add($newTimeline)
  }
  $bank=if($row.referenceOnly){[int]$row.bank}else{0}
  foreach($tl in $cut.Timelines){foreach($d in $tl.Dispositions){if($m.Resources[$d.ResourceIndex].Unk48 -eq 187){continue};if(-not @($d.CustomData|Where-Object Name -CEQ ('begin'+$sel+'Id')).Count){continue};if($d.StartFrame -eq 0){$hasStart=$true}
   foreach($pair in @(@(('begin'+$sel+'Id'),$row.id),@(('begin'+$sel+'Bank'),$bank),@(('end'+$sel+'Id'),-1),@(('end'+$sel+'Bank'),-1))){$f=@($d.CustomData|Where-Object Name -CEQ $pair[0]);if($f.Count -ne 1){throw 'MQB 分组选择器不完整'};$f=$f[0];$changes+=@{field=$f;value=$f.Value;sequences=@($f.Sequences)};$f.Value=[Convert]::ChangeType($pair[1],$f.Value.GetType());$f.Sequences.Clear()}
  }}
  if(-not $hasStart){throw ('此分镜没有从第零帧开始的原生 '+$sel+' 选择器，不能安全导出')}
 }
 $mqb=Join-Path $q.output ($q.name+'.mqb');$m.Write($mqb);$me.Bytes=[IO.File]::ReadAllBytes($mqb);$b.Write($pack)
 $rb=[SoulsFormats.BND4]::Read($pack);$rm=[SoulsFormats.MQB]::Read(@($rb.Files|Where-Object Name -Match '\.mqb$')[0].Bytes)
 if((Graph $rm) -cne (Graph $m)){throw 'MQB 原生数据回读不同'}
 # Restore only edited selectors to prove all masks, other selectors, resources and tracks are untouched.
 foreach($change in $changes){$change.field.Value=$change.value;foreach($s in $change.sequences){$change.field.Sequences.Add($s)}}
 while($m.Resources.Count -gt $originalResources){$m.Resources.RemoveAt($m.Resources.Count-1)};for($ci=0;$ci -lt $m.Cuts.Count;$ci++){while($m.Cuts[$ci].Timelines.Count -gt $originalTimelines[$ci]){$m.Cuts[$ci].Timelines.RemoveAt($m.Cuts[$ci].Timelines.Count-1)}}
 if((Graph $m) -cne $mqbBefore){throw 'MQB 非目标字段发生变化'}
}
if($q.lightEdits.Count -and !$q.standalone){. "$PSScriptRoot/actor_lights.ps1";Write-ActorLights $q $assigned}
Result @{passed=$true;gparam=$target;assigned=$assigned;originalRowsPreserved=$true;mqbOtherFieldsPreserved=$true;gameTested=$false}
