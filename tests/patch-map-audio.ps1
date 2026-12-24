param([string]$GameDirectory,[string]$Source,[string]$Output,[string]$SoulsDll,[string]$Report)
$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -TypeDefinition 'using System.Runtime.InteropServices;public class SoundPatchDll{[DllImport("kernel32.dll",CharSet=CharSet.Unicode)]public static extern bool SetDllDirectory(string p);}'
[SoundPatchDll]::SetDllDirectory($GameDirectory)|Out-Null;Add-Type -LiteralPath $SoulsDll
$b=[SoulsFormats.BND4]::Read($Source);$me=$b.Files|Where-Object Name -Match '\.mqb$'|Select-Object -First 1;$m=[SoulsFormats.MQB]::Read($me.Bytes);$before=@{};foreach($entry in $b.Files){if($entry -ne $me){$before[$entry.Name]=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($entry.Bytes))}}
$mapping=@{110100104=990423001;110100105=990423002};$changed=@()
for($ci=0;$ci -lt $m.Cuts.Count;$ci++){
 $cut=$m.Cuts[$ci];$actor=@();for($ti=0;$ti -lt $cut.Timelines.Count;$ti++){foreach($d in $cut.Timelines[$ti].Dispositions){$r=$m.Resources[$d.ResourceIndex];if($r.Unk48 -eq 1 -and $r.Name -match '^c9904(?:_|$)'){$actor+=,$ti;break}}}
 foreach($tl in $cut.Timelines){foreach($d in $tl.Dispositions){$id=$d.CustomData|Where-Object Name -CEQ 'seId';$type=$d.CustomData|Where-Object Name -CEQ 'seType';if($null -ne $id -and $type.Value -eq 4 -and $mapping.ContainsKey([int]$id.Value)){if($actor.Count -ne 1){throw '当前分镜没有唯一的魔渊实例来绑定新声效'};$old=[int]$id.Value;$id.Value=[Convert]::ChangeType($mapping[$old],$id.Value.GetType());$type.Value=[Convert]::ChangeType(1,$type.Value.GetType());$d.Unk28=$actor[0];$changed+=@{cut=$ci;old=$old;new=$id.Value;start=$d.StartFrame;duration=$d.Duration;ownerTimeline=$d.Unk28}}}}
}
if($changed.Count -ne 2){throw ('预期替换2个声效，实际为'+$changed.Count)}
$mqb=$Output+'.mqb';$m.Write($mqb);$me.Bytes=[IO.File]::ReadAllBytes($mqb);$b.Write($Output);$check=[SoulsFormats.BND4]::Read($Output)
foreach($entry in $check.Files){if($before.ContainsKey($entry.Name) -and [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($entry.Bytes)) -cne $before[$entry.Name]){throw '非MQB的场景数据被意外修改'}}
@{passed=$true;changed=$changed;allOriginalHkxBytesPreserved=$true;cutCount=$m.Cuts.Count;gameTested=$false}|ConvertTo-Json -Depth 9|Set-Content -LiteralPath $Report -Encoding utf8
Write-Host 'Staged two portable sound calls; original scene HKX preserved'
