param([Parameter(Mandatory=$true)][string]$Request)
$ErrorActionPreference='Stop'
trap { [Console]::Error.WriteLine($_.Exception.ToString());[Console]::Error.WriteLine($_.ScriptStackTrace);exit 1 }
$q=Get-Content -LiteralPath $Request -Raw -Encoding utf8|ConvertFrom-Json
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class CgDofDll { [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] public static extern bool SetDllDirectory(string p); }'
[CgDofDll]::SetDllDirectory([string]$q.gameDirectory)|Out-Null
Add-Type -LiteralPath $q.soulsDll
function Result($r){$r|ConvertTo-Json -Depth 50 -Compress|Set-Content -LiteralPath $q.result -Encoding utf8}
function SetField($d,[string]$name,$value){$field=$d.CustomData|Where-Object Name -CEQ $name;if($null -eq $field){throw ('缺少原生景深字段 '+$name)};$field.Value=[Convert]::ChangeType($value,$field.Value.GetType());$field.Sequences.Clear()}
function Lens($g){$a=@($g.Groups|Where-Object Name2 -CEQ 'Lens Simulation');if($a.Count -ne 1){throw 'GPARAM 没有唯一的 Lens Simulation 组'};return $a[0]}
function AddDofSegment($m,$cut,$row){
 # Read a fresh typed template for every capsule; never reuse mutable resources.
 $template=[SoulsFormats.BND4]::Read([string]$q.templateBundle);$tm=[SoulsFormats.MQB]::Read(@($template.Files|Where-Object Name -Match '\.mqb$')[0].Bytes);$found=$false
 foreach($tc in $tm.Cuts){foreach($tt in $tc.Timelines){foreach($td in $tt.Dispositions){if(@($td.CustomData|Where-Object Name -CEQ 'beginDofId').Count){$tl=$tt;$d=$td;$r=$tm.Resources[$d.ResourceIndex];$found=$true;break}};if($found){break}};if($found){break}}
 if(-not $found){throw '模板缺少原生景深场景参数'}
 $r.ParentIndex=-1;$r.Name=('CG Studio Native DOF [{0}:{1}]' -f $row.start,$row.end);$d.ResourceIndex=$m.Resources.Count;$m.Resources.Add($r)
 $d.ID=1+[int](($m.Cuts.Timelines.Dispositions.ID|Measure-Object -Maximum).Maximum);$d.Unk08=$cut.Timelines.Count;$d.Unk28=-1;$d.StartFrame=[single]$row.start;$d.Duration=[single]($row.end-$row.start+1);$d.Unk18=$d.Duration+1;$d.Unk1C=$d.Duration+1
 # Scene-parameter templates contain other groups too: disable every selector
 # in this new capsule so lighting/fog/LUT remain on their original dispositions.
 foreach($field in $d.CustomData){$field.Value=[Convert]::ChangeType(-1,$field.Value.GetType());$field.Sequences.Clear()}
 SetField $d 'beginDofId' $row.id;SetField $d 'beginDofBank' 0
 $d.Transforms.Clear();$tl.Dispositions.Clear();$tl.Dispositions.Add($d);$cut.Timelines.Add($tl)
}
function Profiles($g){
 $group=Lens $g;$ids=@($group.Params.ValueIDs|Sort-Object -Unique);$rows=@()
 foreach($id in $ids){$values=[ordered]@{};foreach($p in $group.Params){$i=$p.ValueIDs.IndexOf([int]$id);if($i -ge 0){$values[$p.Name2]=$p.Values[$i]}};if($values.Contains('Lens F') -and $values.Contains('UseCameraFocus')){$rows+=@{id=[int]$id;values=$values}}}
 return ,$rows
}
if($q.action -eq 'read'){
 $g=[SoulsFormats.GPARAM]::Read([string]$q.source);$rows=Profiles $g;if($rows.Count -eq 0){throw '该 GPARAM 没有完整的原生 CG 景深配置'}
 Result @{profiles=@($rows);fields=@((Lens $g).Params|ForEach-Object {@{name=$_.Name2;type=$_.Type.ToString()}})};exit
}
if($q.action -ne 'export'){throw '未知景深操作'}
$bytes=[Convert]::FromBase64String($q.snapshot.bytesBase64);$hash=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant();if($hash -cne $q.snapshot.sha256){throw '原生景深快照哈希错误'}
$g=[SoulsFormats.GPARAM]::Read($bytes);$before=[SoulsFormats.GPARAM]::Read($bytes);$group=Lens $g;$used=@{};foreach($id in $g.Groups.Params.ValueIDs){$used[[int]$id]=$true};$next=1000;$assigned=@()
foreach($row in $q.profiles){
 while($used.ContainsKey($next)){$next++};if($next -gt 32767){throw '没有可用的原生景深编号（Int16）'};$id=$next;$used[$next]=$true;$next++
 foreach($p in $group.Params){
  $index=$p.ValueIDs.IndexOf([int]$row.profileId);if($index -lt 0){throw ('源景深配置缺少 '+$p.Name2)}
  $property=$row.values.PSObject.Properties[$p.Name2];$value=if($null -ne $property){[Convert]::ChangeType($property.Value,$p.Values[$index].GetType())}else{$p.Values[$index]}
  if($value -is [single] -and ([single]::IsNaN($value) -or [single]::IsInfinity($value))){throw ('原生浮点数溢出 '+$p.Name2)}
  if($p.Name2 -in @('Lens F','Av (絞り値)','FilmSize(mm)') -and $value -le 0){throw '原生光圈参数转为 Float32 后不能为零'}
  $p.ValueIDs.Add($id);$p.Values.Add($value);if($p.TimeOfDay.Count -gt 0){$p.TimeOfDay.Add($p.TimeOfDay[$index])}
 }
 $gi=$g.Groups.IndexOf($group);$unk=@($g.Unk3s|Where-Object GroupIndex -eq $gi);if($unk.Count -ne 1){throw 'Lens Simulation 索引表不完整'};$unk[0].ValueIDs.Add($id)
 $assignment=@{index=[int]$row.index;id=$id}
 if($null -ne $row.PSObject.Properties['start']){$assignment.start=[int]$row.start;$assignment.end=[int]$row.end}
 $assigned+=$assignment
}
$folder=Join-Path $q.output 'param/drawparam';[IO.Directory]::CreateDirectory($folder)|Out-Null;$target=Join-Path $folder ($q.name+'.gparam.dcx')
if($q.profiles.Count -eq 0){[IO.File]::WriteAllBytes($target,$bytes)}else{$g.Write($target)}
$check=[SoulsFormats.GPARAM]::Read($target)
# Preserve every existing group, field, row and per-row time, including unknown data.
for($gi=0;$gi -lt $before.Groups.Count;$gi++){
 $a=$before.Groups[$gi];$b=$check.Groups[$gi];if($a.Name1 -cne $b.Name1 -or $a.Name2 -cne $b.Name2 -or $a.Params.Count -ne $b.Params.Count){throw 'GPARAM 分组发生意外变化'}
 for($pi=0;$pi -lt $a.Params.Count;$pi++){$pa=$a.Params[$pi];$pb=$b.Params[$pi];if($pa.Name1 -cne $pb.Name1 -or $pa.Name2 -cne $pb.Name2 -or $pa.Type -ne $pb.Type){throw 'GPARAM 字段身份变化'};for($j=0;$j -lt $pa.Values.Count;$j++){if($pa.ValueIDs[$j] -ne $pb.ValueIDs[$j] -or -not $pa.Values[$j].Equals($pb.Values[$j])){throw '原 GPARAM 数值被修改'}}}
}
# Normalize only our appended rows, then compare the full original object graph.
$normalized=[SoulsFormats.GPARAM]::Read($target);$nl=Lens $normalized
foreach($row in $assigned){foreach($p in $nl.Params){$i=$p.ValueIDs.IndexOf([int]$row.id);if($i -ge 0){$p.ValueIDs.RemoveAt($i);$p.Values.RemoveAt($i);if($p.TimeOfDay.Count -gt $i){$p.TimeOfDay.RemoveAt($i)}}};$gi=$normalized.Groups.IndexOf($nl);foreach($u in $normalized.Unk3s|Where-Object GroupIndex -eq $gi){$null=$u.ValueIDs.Remove([int]$row.id)}}
if(($before|ConvertTo-Json -Depth 30 -Compress) -cne ($normalized|ConvertTo-Json -Depth 30 -Compress)){throw 'GPARAM 非景深数据或原有索引发生变化'}
if($assigned.Count -gt 0){
 if(!$q.standalone){
 $pack=Join-Path $q.output ('cutscene/'+$q.name+'.cutscenebnd.dcx');$binder=[SoulsFormats.BND4]::Read($pack);$me=@($binder.Files|Where-Object Name -Match '\.mqb$')[0];$m=[SoulsFormats.MQB]::Read($me.Bytes);$mqbBefore=[SoulsFormats.MQB]::Read($me.Bytes)
 $timedCuts=@{}
 foreach($row in $assigned|Where-Object {$_.ContainsKey('start')}){
  if(-not $timedCuts.ContainsKey([int]$row.index)){
   $cut=$m.Cuts[$row.index]
   foreach($tl in $cut.Timelines){foreach($d in $tl.Dispositions){foreach($name in @('beginDofId','beginDofBank','endDofId','endDofBank')){if(@($d.CustomData|Where-Object Name -CEQ $name).Count){SetField $d $name -1}}}}
   $timedCuts[[int]$row.index]=$true
  }
  AddDofSegment $m $m.Cuts[$row.index] $row
 }
 foreach($row in $assigned){
  if($row.ContainsKey('start')){continue}
  $cut=$m.Cuts[$row.index];$matched=0;$hasStart=$false
  foreach($tl in $cut.Timelines){foreach($d in $tl.Dispositions){$field=$d.CustomData|Where-Object Name -CEQ 'beginDofId';if($null -ne $field){SetField $d 'beginDofId' $row.id;SetField $d 'beginDofBank' 0;foreach($name in @('endDofBank','endDofId')){SetField $d $name -1};$matched++;if($d.StartFrame -eq 0){$hasStart=$true}}}}
  if(-not $hasStart){
   $template=[SoulsFormats.BND4]::Read([string]$q.templateBundle);$tm=[SoulsFormats.MQB]::Read(@($template.Files|Where-Object Name -Match '\.mqb$')[0].Bytes);$found=$false
   foreach($tc in $tm.Cuts){foreach($tt in $tc.Timelines){foreach($td in $tt.Dispositions){if(@($td.CustomData|Where-Object Name -CEQ 'beginDofId').Count){$tl=$tt;$d=$td;$r=$tm.Resources[$d.ResourceIndex];$found=$true;break}};if($found){break}};if($found){break}}
   if(-not $found){throw '模板缺少原生景深场景参数'}
   $r.ParentIndex=-1;$r.Name='CG Studio Native DOF';$d.ResourceIndex=$m.Resources.Count;$m.Resources.Add($r);$d.ID=1+[int](($m.Cuts.Timelines.Dispositions.ID|Measure-Object -Maximum).Maximum);$d.Unk08=$cut.Timelines.Count;$d.Unk28=-1;$d.StartFrame=0;$d.Duration=$cut.Duration+1;$d.Unk18=$d.Duration+1;$d.Unk1C=$d.Duration+1
   foreach($field in $d.CustomData){$field.Value=[Convert]::ChangeType(-1,$field.Value.GetType());$field.Sequences.Clear()};SetField $d 'beginDofId' $row.id;SetField $d 'beginDofBank' 0
   $d.Transforms.Clear();$tl.Dispositions.Clear();$tl.Dispositions.Add($d);$cut.Timelines.Add($tl)
  }
 }
 $mqb=Join-Path $q.output ($q.name+'.mqb');$m.Write($mqb);$me.Bytes=[IO.File]::ReadAllBytes($mqb);$binder.Write($pack)
 $rb=[SoulsFormats.BND4]::Read($pack);$rm=[SoulsFormats.MQB]::Read(@($rb.Files|Where-Object Name -Match '\.mqb$')[0].Bytes)
 foreach($row in $assigned){
  $dis=@($rm.Cuts[$row.index].Timelines.Dispositions|Where-Object {@($_.CustomData|Where-Object Name -CEQ 'beginDofId').Count})
  if($row.ContainsKey('start')){
   $matching=@($dis|Where-Object {($_.CustomData|Where-Object Name -CEQ 'beginDofId').Value -eq $row.id})
   if($matching.Count -ne 1 -or $matching[0].StartFrame -ne $row.start -or $matching[0].Duration -ne ($row.end-$row.start+1)){throw 'MQB 分段景深编号或区间回读错误'}
   foreach($f in $matching[0].CustomData){$expected=if($f.Name -ceq 'beginDofId'){$row.id}elseif($f.Name -ceq 'beginDofBank'){0}else{-1};if($f.Value -ne $expected -or $f.Sequences.Count){throw '新增景深胶囊包含非景深选择器'}}
  }else{foreach($d in $dis){if(($d.CustomData|Where-Object Name -CEQ 'beginDofId').Value -ne $row.id){throw 'MQB 景深编号回读错误'}}}
 }
 foreach($index in $timedCuts.Keys){$active=@($rm.Cuts[$index].Timelines.Dispositions|Where-Object {($null -ne ($_.CustomData|Where-Object Name -CEQ 'beginDofId')) -and ($_.CustomData|Where-Object Name -CEQ 'beginDofId').Value -ge 0});if($active.Count -ne @($assigned|Where-Object {$_.index -eq $index}).Count){throw 'MQB 存在未禁用的旧景深引用'}}
 # Full object-graph proof: remove only newly appended capsules/resources, then
 # mask permitted DOF selector changes in both typed MQBs. Unknowns and masks
 # on every original disposition must survive unchanged.
 $mn=[SoulsFormats.MQB]::Read(@($rb.Files|Where-Object Name -Match '\.mqb$')[0].Bytes)
 while($mn.Resources.Count -gt $mqbBefore.Resources.Count){$mn.Resources.RemoveAt($mn.Resources.Count-1)}
 for($ci=0;$ci -lt $mqbBefore.Cuts.Count;$ci++){
  while($mn.Cuts[$ci].Timelines.Count -gt $mqbBefore.Cuts[$ci].Timelines.Count){$mn.Cuts[$ci].Timelines.RemoveAt($mn.Cuts[$ci].Timelines.Count-1)}
  if(@($assigned|Where-Object index -eq $ci).Count){foreach($obj in @($mn.Cuts[$ci],$mqbBefore.Cuts[$ci])){foreach($tl in $obj.Timelines){foreach($d in $tl.Dispositions){foreach($name in @('beginDofId','beginDofBank','endDofId','endDofBank')){if(@($d.CustomData|Where-Object Name -CEQ $name).Count){SetField $d $name -1}}}}}}
 }
 if(($mn|ConvertTo-Json -Depth 50 -Compress) -cne ($mqbBefore|ConvertTo-Json -Depth 50 -Compress)){throw 'MQB 原有非景深数据、未知字段或 mask 发生变化'}
 }
 $profiles=Profiles $check;foreach($row in $assigned){if(@($profiles|Where-Object id -eq $row.id).Count -ne 1){throw 'GPARAM 景深编号回读错误'}}
 for($ri=0;$ri -lt $assigned.Count;$ri++){$row=$assigned[$ri];$requestRow=@($q.profiles)[$ri];foreach($p in (Lens $check).Params){$i=$p.ValueIDs.IndexOf([int]$row.id);$original=$requestRow.values.PSObject.Properties[$p.Name2];if($null -ne $original){$expected=[Convert]::ChangeType($original.Value,$p.Values[$i].GetType());if(-not $expected.Equals($p.Values[$i])){throw ('新增原生参数回读不同 '+$p.Name2)}}}}
}
Result @{passed=$true;gparam=$target;assigned=@($assigned);originalRowsPreserved=$true;mqbOtherFieldsPreserved=$true;timedIntervalsVerified=$true;gameTested=$false}
