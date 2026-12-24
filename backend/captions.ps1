# Caption-only changes. No writes outside the current export staging directory.
function HashBytes([byte[]]$bytes){[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes))}
function ReadBinder($path){[SoulsFormats.BND4]::Read([string]$path)}
function Entry($b,$suffix){
 $found=@($b.Files|Where-Object {($_.Name -split '[\\/]')[-1] -ieq $suffix})
 if($found.Count -ne 1){throw "字幕导出缺少唯一条目 $suffix"}
 return $found[0]
}
function TextFile($binder){
 $a=@($binder.Files|Where-Object ID -eq 1)
 if($a.Count -ne 1){throw '会话文本表 ID 1 不唯一'}
 return $a[0]
}
function ReadTable($file){
 $table=[SoulsFormats.PARAM]::Read($file.Bytes)
 if($table.ParamType -ne 'TALK_PARAM_ST'){throw 'TalkParam 类型错误'}
 $table.ApplyParamdef($def)
 return $table
}
function ReadText($file){[SoulsFormats.FMG]::Read($file.Bytes)}
function AddRow($list,$row){
 $i=0;while($i -lt $list.Count -and $list[$i].ID -lt $row.ID){$i++}
 if($i -lt $list.Count -and $list[$i].ID -eq $row.ID){throw "编号冲突 $($row.ID)"}
 $list.Insert($i,$row)
}
function CheckBundle($before,$published){
 $after=ReadBinder $published
 if($before.Files.Count -ne $after.Files.Count){throw '导出条目数变化'}
 for($j=0;$j -lt $after.Files.Count;$j++){
  $a=$before.Files[$j];$b=$after.Files[$j]
  if($a.Name -cne $b.Name -or $a.ID -ne $b.ID -or $a.Flags -ne $b.Flags -or (HashBytes $a.Bytes) -ne (HashBytes $b.Bytes)){throw "回读条目异常 $($a.Name)"}
 }
 return $after
}
function Silent($r){
 foreach($cell in $r.Cells){if($cell.Def.InternalName -like 'soundId*' -and $cell.Value -ne -1){return $false}}
 return $true
}
function RemoveManagedRows($table,$text,$touched){
 for($j=$table.Rows.Count-1;$j -ge 0;$j--){if($touched.ContainsKey($table.Rows[$j].ID)){$table.Rows.RemoveAt($j)}}
 for($j=$text.Entries.Count-1;$j -ge 0;$j--){if($touched.ContainsKey($text.Entries[$j].ID)){$text.Entries.RemoveAt($j)}}
}
function MakeCaption($scene,$cut,$row,$talk,$uid,$parent){
 $res=[SoulsFormats.MQB+Resource]::new();$res.Name='字幕';$res.Path='';$res.Unk48=27;$res.ParentIndex=-1
 $tl=[SoulsFormats.MQB+Timeline]::new();$tl.Unk10=3
 $d=[SoulsFormats.MQB+Disposition]::new()
 $d.ID=$uid;$d.ResourceIndex=$scene.Resources.Count;$scene.Resources.Add($res);$d.Unk08=$cut.Timelines.Count;$d.Unk28=$parent
 $d.StartFrame=[int]$row.start;$d.Duration=[int]$row.duration;$d.Unk18=$d.Duration+1;$d.Unk1C=$d.Duration+1
 foreach($field in 'talkParamId','dmypolyId'){
  $x=[SoulsFormats.MQB+CustomData]::new();$x.Name=$field;$x.Type=6
  if($field -eq 'talkParamId'){$x.Value=[int]$talk}else{$x.Value=[int]-1}
  $d.CustomData.Add($x)
 }
 $xf=[SoulsFormats.MQB+Transform]::new();$xf.Scale=[Numerics.Vector3]::One;$d.Transforms.Add($xf)
 $tl.Dispositions.Add($d);$cut.Timelines.Add($tl)
}
$def=[SoulsFormats.PARAMDEF]::XmlDeserialize((Join-Path $PSScriptRoot 'TalkParam.xml'))
$pg=ReadBinder $q.param;$mf=ReadBinder $q.msg
$pf=Entry $pg 'TalkParam.param';$fm=TextFile $mf
$table=ReadTable $pf;$text=ReadText $fm
$ref=$table[1000100];if($null -eq $ref){throw '缺少过场对白模板 1000100'}
$oldTable=ReadTable $pf;$oldText=ReadText $fm
$talkById=@{};$textById=@{};$refs=@{}
foreach($r in $table.Rows){$talkById[$r.ID]=$r;foreach($k in 'textId','textId_female'){$id0=$r[$k].Value;if($id0 -ge 0 -and $id0 -ne $r.ID){$refs[$id0]=$true}}}
foreach($r in $text.Entries){$textById[$r.ID]=$r}
$pack=Join-Path $q.output ('cutscene/'+$q.name+'.cutscenebnd.dcx')
$bundle=ReadBinder $pack;$me=Entry $bundle ($q.name+'.mqb')
$scene=[SoulsFormats.MQB]::Read($me.Bytes)
$uid=1+[int]($scene.Cuts.Timelines.Dispositions.ID|Measure-Object -Maximum).Maximum
$touched=@{};$used=@{};$proof=@();$written=0
foreach($group in $q.captionRows){
 $ci=[int]$group.index;$cut=$scene.Cuts[$ci];$parent=-1
 for($k=0;$k -lt $cut.Timelines.Count;$k++){
  $tl=$cut.Timelines[$k]
  for($j=$tl.Dispositions.Count-1;$j -ge 0;$j--){
   $d=$tl.Dispositions[$j];$kind=$scene.Resources[$d.ResourceIndex].Unk48
   if($kind -eq 265){$parent=$k}
   if($kind -eq 27){
    $tid=($d.CustomData|Where-Object Name -ceq 'talkParamId').Value
    if($group.managed -contains $tid){$tl.Dispositions.RemoveAt($j)}
   }
  }
 }
 foreach($s in $group.entries){
  $id=[int]$s.preferred;$marker='CGStudio_'+$q.name+'_'+$s.tag
  # Foreign rows, voiced dialogue and shared text must never be overwritten.
  for($attempt=0;$attempt -lt 100000;$attempt++){
   $r=$talkById[$id];$e=$textById[$id]
   if(!$used.ContainsKey($id) -and !$refs.ContainsKey($id)){
    if(!$r -and !$e){break}
    if($r -and $e -and $r['textId'].Value -eq $id -and $r['textId_female'].Value -eq $id -and (Silent $r)){
     if($r.Name -ceq $marker -or $e.Text -ceq $s.text){break}
    }
   }
   if($attempt -eq 0){$id=1600000000+[int]([Convert]::ToUInt32($s.tag.Substring(0,8),16)%300000000)}else{$id++}
  }
  if($attempt -eq 100000){throw '无法分配独立字幕编号'}
  $used[$id]=$true
  if(!$r){
   $r=[SoulsFormats.PARAM+Row]::new($ref);$r.ID=$id;$r.Name=$marker
   foreach($cell in $r.Cells){
    if($cell.Def.InternalName -like 'soundId*'){$cell.Value=[int]-1}
    if($cell.Def.InternalName -like 'textId*'){$cell.Value=[int]$id}
   }
   $e=[SoulsFormats.FMG+Entry]::new($id,[string]$s.text)
   AddRow $table.Rows $r;AddRow $text.Entries $e
   $touched[$id]=$true;$written++
  }elseif($e.Text -cne $s.text){$e.Text=[string]$s.text;$touched[$id]=$true;$written++}
  MakeCaption $scene $cut $s $id $uid $parent
  $proof+=@{cut=$ci;talkId=$id;start=[int]$s.start;duration=[int]$s.duration;text=[string]$s.text;uid=$uid}
  $uid++
 }
}
$gp=Join-Path $q.output 'param/gameparam/gameparam.parambnd.dcx'
$mp=Join-Path $q.output 'msg/zhocn/menu.msgbnd.dcx'
$mq=Join-Path $q.output ($q.name+'.mqb')
foreach($file in $gp,$mp){$null=[IO.Directory]::CreateDirectory((Split-Path $file))}
if($written){
 $pf.Bytes=$table.Write();$fm.Bytes=$text.Write();$pg.Write($gp);$mf.Write($mp)
}else{[IO.File]::Copy($q.param,$gp,$true);[IO.File]::Copy($q.msg,$mp,$true)}
$me.Bytes=$scene.Write();[IO.File]::WriteAllBytes($mq,$me.Bytes);$bundle.Write($pack)
$bg=CheckBundle $pg $gp;$bm=CheckBundle $mf $mp;$bc=CheckBundle $bundle $pack
$outT=ReadTable (Entry $bg 'TalkParam.param');$outF=ReadText (TextFile $bm)
$check=[SoulsFormats.MQB]::Read((Entry $bc ($q.name+'.mqb')).Bytes)
if($proof.Count -ne $q.count){throw '字幕数量不一致'}
foreach($line in $proof){
 $rid=$line.talkId;$r=$outT[$rid];$e=@($outF.Entries|Where-Object ID -eq $rid)
 if(!$r -or $r['textId'].Value -ne $rid -or $r['textId_female'].Value -ne $rid -or !(Silent $r) -or $e.Count -ne 1 -or $e[0].Text -cne $line.text){throw "字幕文本回读错误 $rid"}
 $c=$check.Cuts[$line.cut];$ds=@($c.Timelines.Dispositions|Where-Object ID -eq $line.uid)
 if($ds.Count -ne 1 -or $ds[0].StartFrame -ne $line.start -or $ds[0].Duration -ne $line.duration -or $check.Resources[$ds[0].ResourceIndex].Unk48 -ne 27 -or ($ds[0].CustomData|Where-Object Name -ceq 'talkParamId').Value -ne $rid){throw "字幕时间回读错误 $rid"}
}
RemoveManagedRows $outT $outF $touched;RemoveManagedRows $oldTable $oldText $touched
if((HashBytes $outT.Write()) -ne (HashBytes $oldTable.Write()) -or (HashBytes $outF.Write()) -ne (HashBytes $oldText.Write())){throw '非字幕参数或文本发生变化，取消导出'}
WriteResult @{passed=$true;files=@($gp,$mp);entries=$proof;changed=$written;unrelatedRowsVerified=$true;sourceParam=$q.param;sourceMsg=$q.msg}
