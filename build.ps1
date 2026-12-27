# Сборка ChessCoach.exe встроенным в Windows компилятором C# (ничего ставить не нужно).
param([string]$Out = "$PSScriptRoot\dist\ChessCoach.exe", [string]$Version = "")
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot; $obj = "$root\obj"
New-Item -ItemType Directory -Force $obj, (Split-Path $Out) | Out-Null

function Compress-Payload($src, $dst) {
  if ((Test-Path $dst) -and (Get-Item $dst).LastWriteTime -gt (Get-Item $src).LastWriteTime) { return }
  $in = [IO.File]::OpenRead($src); $f = [IO.File]::Create($dst)
  $f.Write([BitConverter]::GetBytes([long]$in.Length), 0, 8)
  $gz = [IO.Compression.GZipStream]::new($f, [IO.Compression.CompressionLevel]::Optimal)
  $in.CopyTo($gz); $gz.Dispose(); $f.Dispose(); $in.Dispose()
}
Compress-Payload "$root\vendor\stockfish.exe" "$obj\stockfish.gz"
Compress-Payload "$root\vendor\WebView2Loader.dll" "$obj\loader.gz"
Get-ChildItem "$root\vendor\lc0" -File | ForEach-Object { Compress-Payload $_.FullName "$obj\lc0-$($_.Name).gz" }

$png = [IO.File]::ReadAllBytes("$root\vendor\icon.png")
$w = [IO.BinaryWriter]::new([IO.File]::Create("$obj\app.ico"))
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]1); $w.Write([byte[]](0, 0, 0, 0)); $w.Write([uint16]1); $w.Write([uint16]32)
$w.Write([uint32]$png.Length); $w.Write([uint32]22); $w.Write($png); $w.Dispose()

$a = @('/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', "/out:$Out",
  "/win32icon:$obj\app.ico", "/win32manifest:$root\host\app.manifest",
  "/r:$root\vendor\Microsoft.Web.WebView2.Core.dll", "/r:$root\vendor\Microsoft.Web.WebView2.WinForms.dll",
  '/r:System.dll', '/r:System.Core.dll', '/r:System.Net.Http.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll', '/r:System.Web.Extensions.dll',
  "/resource:$root\vendor\Microsoft.Web.WebView2.Core.dll,Microsoft.Web.WebView2.Core.dll",
  "/resource:$root\vendor\Microsoft.Web.WebView2.WinForms.dll,Microsoft.Web.WebView2.WinForms.dll",
  "/resource:$obj\stockfish.gz,stockfish.exe", "/resource:$obj\loader.gz,WebView2Loader.dll")
# web\sf (Stockfish WASM), web\maia (ONNX для браузера) и _headers нужны только веб-версии.
Get-ChildItem "$root\web" -Recurse -File | Where-Object { $_.FullName -notlike "$root\web\sf\*" -and $_.FullName -notlike "$root\web\maia\*" -and $_.Name -ne '_headers' } | ForEach-Object { $a += "/resource:$($_.FullName),web/$($_.FullName.Substring("$root\web\".Length).Replace('\','/'))" }
Get-ChildItem "$root\vendor\lc0" -File | ForEach-Object { $a += "/resource:$obj\lc0-$($_.Name).gz,lc0/$($_.Name)" }
Get-ChildItem "$root\vendor\maia" -File | ForEach-Object { $a += "/resource:$($_.FullName),maia/$($_.Name)" }
Get-ChildItem "$root\vendor\licenses" -File | ForEach-Object { $a += "/resource:$($_.FullName),web/licenses/$($_.Name)" }
if ([string]::IsNullOrWhiteSpace($Version)) {
  if (-not [string]::IsNullOrWhiteSpace($env:TAG)) { $Version = $env:TAG } else { $Version = 'dev' }
}
$Version = $Version.Trim()
$escVer = $Version.Replace('\', '\\').Replace('"', '\"')
$verLines = @('using System.Reflection;', "[assembly: AssemblyInformationalVersion(`"$escVer`")]")
if ($Version -match '^v?(\d+)\.(\d+)\.(\d+)$') {
  $verLines += "[assembly: AssemblyFileVersion(`"$($Matches[1]).$($Matches[2]).$($Matches[3]).0`")]"
}
[IO.File]::WriteAllText("$obj\Version.cs", ($verLines -join "`r`n") + "`r`n", [Text.UTF8Encoding]::new($false))

& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" @a "$root\host\Program.cs" "$root\host\Updater.cs" "$root\host\WindowBounds.cs" "$obj\Version.cs"
if ($LASTEXITCODE) { throw 'csc: ошибка сборки' }
"{0}  {1:N1} МБ  ({2})" -f $Out, ((Get-Item $Out).Length / 1MB), $Version
