# Author type 187 with the same local parent and timing layout as s10_00_0000.
function Write-ActorLights($q,$assigned) {
 $pack=Join-Path $q.output ('cutscene/'+$q.name+'.cutscenebnd.dcx')
 $bundle=[SoulsFormats.BND4]::Read($pack)
 $entry=@($bundle.Files|Where-Object Name -Match '\.mqb$')[0]
 $movie=[SoulsFormats.MQB]::Read($entry.Bytes)
 $nextId=1+[int](($movie.Cuts.Timelines.Dispositions.ID|Measure-Object -Maximum).Maximum)
 $ri=-1
 foreach($edit in $q.lightEdits){
  $cut=$movie.Cuts[$edit.index];$parents=@()
  for($i=0;$i -lt $cut.Timelines.Count;$i++){
   foreach($d in $cut.Timelines[$i].Dispositions){
    $res=$movie.Resources[$d.ResourceIndex]
    if($res.Unk48 -eq 1 -and $res.Name -ceq $edit.actor){$parents+=$i;break}
   }
  }
  if($parents.Count -ne 1){throw ('角色灯光找不到唯一的本地角色轨道 '+$edit.actor+' / '+$cut.Name)}
  $owner=$parents[0]
  foreach($tl in $cut.Timelines){
   for($j=$tl.Dispositions.Count-1;$j -ge 0;$j--){
    $d=$tl.Dispositions[$j]
    if($d.Unk28 -eq $owner -and $movie.Resources[$d.ResourceIndex].Unk48 -eq 187){
     if(!$edit.replace){throw ('已有未导入的角色灯光 '+$edit.actor+'，请重新导入原 CG 后编辑')}
     $tl.Dispositions.RemoveAt($j)
    }
   }
  }
  $clips=@($assigned|Where-Object {$_.actor -ceq $edit.actor -and $_.index -eq $edit.index})
  if(!$clips.Count){continue}
  if($ri -lt 0){
   $res=[SoulsFormats.MQB+Resource]::new();$res.ParentIndex=-1;$res.Unk48=187
   $number=1;while($movie.Resources.Name -contains ('LightSetting_'+$number)){$number++}
   $res.Name='LightSetting_'+$number;$ri=$movie.Resources.Count;$movie.Resources.Add($res)
  }
  $lane=[SoulsFormats.MQB+Timeline]::new();$lane.Unk10=$owner
  foreach($clip in $clips){
   $d=[SoulsFormats.MQB+Disposition]::new();$d.ResourceIndex=$ri;$d.ID=$nextId++;$d.Unk08=$cut.Timelines.Count
   $d.Unk28=$owner;$d.StartFrame=$clip.start;$d.Duration=$clip.duration;$d.Unk18=101;$d.Unk1C=101
   foreach($pair in @(@('beginLightBank',0),@('beginLightId',$clip.id),@('endLightBank',-1),@('endLightId',-1))){
    $f=[SoulsFormats.MQB+CustomData]::new();$f.Name=$pair[0];$f.Type='Short';$f.Value=[int16]$pair[1];$d.CustomData.Add($f)
   }
   $d.Transforms.Add([SoulsFormats.MQB+Transform]::new());$lane.Dispositions.Add($d)
  }
  $cut.Timelines.Add($lane)
 }
 $entry.Bytes=$movie.Write()
 [IO.File]::WriteAllBytes((Join-Path $q.output ($q.name+'.mqb')),$entry.Bytes)
 $bundle.Write($pack)
 $back=[SoulsFormats.BND4]::Read($pack)
 $read=[SoulsFormats.MQB]::Read(@($back.Files|Where-Object Name -Match '\.mqb$')[0].Bytes)
 if((Graph $read) -cne (Graph $movie)){throw '角色灯光 MQB 回读不符'}
}
