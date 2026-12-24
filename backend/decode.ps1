param([string]$Decoder,[string]$Animation,[string]$Compendium,[string]$Skeleton,[string]$Output)
$ErrorActionPreference='Stop'
$base=Split-Path ([IO.Path]::GetFullPath($Decoder)) -Parent
Add-Type -LiteralPath (Join-Path $base 'SoulsFormats.dll')
Add-Type -LiteralPath (Join-Path $base 'SoulsAssetPipeline.dll')
$assembly=[Reflection.Assembly]::LoadFrom([IO.Path]::GetFullPath($Decoder))
$argv=[string[]]@($Animation,$Compendium,$Skeleton,$Output)
$result=$assembly.EntryPoint.Invoke($null,[object[]]@(,$argv))
if($result -is [Threading.Tasks.Task]){$result.GetAwaiter().GetResult()}
if(-not(Test-Path -LiteralPath $Output)){throw '解码器未生成动作数据'}
