param([string]$GameDirectory,[string]$Source,[string]$Output,[string]$Events)
$ErrorActionPreference='Stop'
Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class FixtureDll { [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] public static extern bool SetDllDirectory(string p); }'
[FixtureDll]::SetDllDirectory($GameDirectory)|Out-Null
Add-Type -LiteralPath (Join-Path $GameDirectory 'ModTool/FLVER_Editor_X2.6/Debug/SoulsFormats.dll')
$b=[SoulsFormats.BND4]::Read($Source);$extra=[SoulsFormats.BinderFile]::new();$extra.ID=987654321;$extra.Name='opaque\future-data.bin';$extra.Bytes=[byte[]]@(1,9,3,7);$b.Files.Add($extra)
$me=$b.Files|Where-Object Name -Match '\.mqb$'|Select-Object -First 1;$m=[SoulsFormats.MQB]::Read($me.Bytes);$et=[SoulsFormats.MQB]::Read($Events)
$tl=$et.Cuts[0].Timelines|Where-Object {@($_.Dispositions.CustomData|Where-Object Name -CEQ 'seId').Count -gt 0}|Select-Object -First 1
$d=$tl.Dispositions[0];$r=$et.Resources[$d.ResourceIndex];$r.Name='OriginalCueExtended';$r.Path='preserve-this-path';$r.ParentIndex=-1;$d.ResourceIndex=$m.Resources.Count;$m.Resources.Add($r)
$field=([SoulsFormats.MQB]::Read($Events)).Cuts[0].Timelines[0].Dispositions[0].CustomData[0];$field.Name='futureMarker';$field.Value=[Convert]::ChangeType(7331,$field.Value.GetType());$d.CustomData.Add($field)
$d.StartFrame=5;$d.Duration=1;$d.Unk08=$m.Cuts[0].Timelines.Count;$d.Unk28=3;$d.ID=778899;$d.Transforms.Clear();$x=[SoulsFormats.MQB+Transform]::new();$x.Translation=[Numerics.Vector3]::new(0.12,0.34,0.56);$x.Scale=[Numerics.Vector3]::One;$d.Transforms.Add($x);$m.Cuts[0].Timelines.Add($tl)
$temp=$Output+'.mqb';$m.Write($temp);$me.Bytes=[IO.File]::ReadAllBytes($temp);$b.Write($Output)
