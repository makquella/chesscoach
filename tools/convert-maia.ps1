# Конвертация базовых сетей Maia (1200, 1500, 1800) в ONNX для запуска в браузере (onnxruntime-web).
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$outDir = Join-Path $root 'web\maia'
New-Item -ItemType Directory -Force $outDir | Out-Null

foreach ($lvl in 1200, 1500, 1800) {
  $src = Join-Path $root "vendor\maia\maia-$lvl.pb.gz"
  $dst = Join-Path $outDir "maia-$lvl.onnx"
  & (Join-Path $root 'vendor\lc0\lc0.exe') leela2onnx --input="$src" --output="$dst"
  if ($LASTEXITCODE) { throw "leela2onnx failed for $lvl" }
}
Get-ChildItem $outDir | Select-Object Name, Length
