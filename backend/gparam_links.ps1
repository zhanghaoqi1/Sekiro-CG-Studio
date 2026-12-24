param([string]$Game,[string]$Dll,[string]$Bundle,[string]$OutputFile)
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class LightPathApi { [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] public static extern bool SetDllDirectory(string p); }'
[LightPathApi]::SetDllDirectory($Game)|Out-Null
Add-Type -LiteralPath $Dll
$b=[SoulsFormats.BND4]::Read($Bundle)
$m=[SoulsFormats.MQB]::Read(@($b.Files|Where-Object Name -Match '\.mqb$')[0].Bytes)
$links=for($i=0;$i -lt $m.Cuts.Count;$i++){
 $cut=$m.Cuts[$i]
 foreach($tl in $cut.Timelines){foreach($d in $tl.Dispositions){
  $owner=''
  if($m.Resources[$d.ResourceIndex].Unk48 -eq 187){
   $owner='?'
   if($d.Unk28 -ge 0 -and $d.Unk28 -lt $cut.Timelines.Count -and $cut.Timelines[$d.Unk28].Dispositions.Count){
    $owner=$m.Resources[$cut.Timelines[$d.Unk28].Dispositions[0].ResourceIndex].Name
   }
  }
  $fields=@{};foreach($f in $d.CustomData){$fields[$f.Name]=$f}
  foreach($key in $fields.Keys){
   if($key -cmatch '^(begin|end)(.+)Id$' -and $fields.ContainsKey($Matches[1]+$Matches[2]+'Bank')){
    $bank=$fields[$Matches[1]+$Matches[2]+'Bank']
    if($fields[$key].Value -ge 0){
     @{index=$i;kind=$Matches[1];selector=$Matches[2];bank=$bank.Value;id=$fields[$key].Value;actor=$owner;start=$d.StartFrame;duration=$d.Duration;animated=($bank.Sequences.Count -gt 0 -or $fields[$key].Sequences.Count -gt 0)}
    }
   }
  }
 }}
}
@{durations=@($m.Cuts.Duration);links=@($links)}|ConvertTo-Json -Compress -Depth 6|Set-Content -LiteralPath $OutputFile -Encoding utf8
