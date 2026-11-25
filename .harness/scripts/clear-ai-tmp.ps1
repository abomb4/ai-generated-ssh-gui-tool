<#
用途：安全清理 .harness/tmp 下指定会话的临时目录，不提示确认。
参数：<会话ID> 位置参数；-Help 打印帮助。
依赖：Windows PowerShell 5.1 或 PowerShell Core；在仓库任意目录均可调用。
副作用：仅递归删除 .harness/tmp/<会话ID>；不触碰其他路径。
幂等：目标不存在时提示并成功退出，重复执行无额外副作用。
#>

param(
  [string]$Session,
  [switch]$Help
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Set-Variable -Name MaxSessionLength -Value 64 -Option ReadOnly
Set-Variable -Name WindowsSeparator -Value '\' -Option ReadOnly
Set-Variable -Name HelpText -Option ReadOnly -Value @'
用途：安全清理 .harness/tmp 下指定会话的临时目录，不提示确认。

参数：
  <会话ID>   只含小写字母、数字与连字符，长度不超过 64，例：task-0009
  -Help      打印帮助，不执行清理

约束：无参数只打印帮助；一次只接受一个会话 ID；不接受 --all；目标必须是临时根目录的直接子目录。

常用用法：
  .harness/scripts/clear-ai-tmp.ps1 task-0007
  .harness/scripts/clear-ai-tmp.ps1 task-0009
  .harness/scripts/clear-ai-tmp.ps1 -Help
'@

if ($Help -or [string]::IsNullOrEmpty($Session)) {
  Write-Output $HelpText
  return
}

if ($args.Count -gt 0) {
  [Console]::Error.WriteLine('错误：一次只接受一个会话 ID。')
  Write-Output $HelpText
  exit 2
}

$sessionId = $Session
Set-Variable -Name sessionId -Option ReadOnly

if ($sessionId.Length -gt $MaxSessionLength) {
  [Console]::Error.WriteLine("错误：会话 ID 超过 $MaxSessionLength 个字符。")
  exit 2
}

if ($sessionId -notmatch '^[a-z0-9][a-z0-9-]*$') {
  [Console]::Error.WriteLine('错误：会话 ID 只能包含小写字母、数字与连字符，且不能以连字符开头。')
  exit 2
}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = (Resolve-Path -LiteralPath (Join-Path $scriptDir '../..')).Path
$tmpRoot = Join-Path $repoRoot '.harness/tmp'

if (-not (Test-Path -LiteralPath $tmpRoot -PathType Container)) {
  [Console]::Error.WriteLine("错误：临时根目录不存在：$tmpRoot")
  exit 2
}

$tmpRootFull = (Resolve-Path -LiteralPath $tmpRoot).Path
$target = Join-Path $tmpRootFull $sessionId

if (-not (Test-Path -LiteralPath $target -PathType Container)) {
  Write-Output "会话 $sessionId 的临时目录不存在，无需清理。"
  return
}

$targetItem = Get-Item -LiteralPath $target -Force
$reparseFlag = [IO.FileAttributes]::ReparsePoint
$isReparse = ($targetItem.Attributes -band $reparseFlag) -ne 0

if ($isReparse) {
  [Console]::Error.WriteLine("错误：目标为符号链接或重解析点，拒绝清理：$target")
  exit 2
}

$targetFull = (Resolve-Path -LiteralPath $target).Path
$parentFull = Split-Path -Parent $targetFull
$pathComparison = [StringComparison]::Ordinal

if ([IO.Path]::DirectorySeparatorChar -eq $WindowsSeparator) {
  $pathComparison = [StringComparison]::OrdinalIgnoreCase
}

if (-not $tmpRootFull.Equals($parentFull, $pathComparison)) {
  [Console]::Error.WriteLine("错误：目标不在临时根目录的直接下一层，拒绝清理：$targetFull")
  exit 2
}

Remove-Item -LiteralPath $targetFull -Recurse -Force -Confirm:$false -ErrorAction Stop
Write-Output "已清理临时会话目录：$sessionId"
