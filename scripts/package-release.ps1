param(
  [string]$ReleaseDir = "release"
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$dist = Join-Path $root "dist"
$release = Join-Path $root $ReleaseDir

if (-not (Test-Path (Join-Path $dist "index.html"))) {
  throw "dist/index.html is missing. Run 'pnpm build' first."
}

New-Item -ItemType Directory -Force -Path $release | Out-Null

$pwaZip = Join-Path $release "material-library-pwa.zip"
if (Test-Path $pwaZip) { Remove-Item -LiteralPath $pwaZip -Force }
# The contents of dist must sit at the zip root for static hosts to serve the app correctly.
Compress-Archive -Path (Join-Path $dist "*") -DestinationPath $pwaZip -CompressionLevel Optimal

$sourceZip = Join-Path $release "material-library-source.zip"
if (Test-Path $sourceZip) { Remove-Item -LiteralPath $sourceZip -Force }
$items = @(
  "src",
  "tests",
  "public",
  "android",
  "docs",
  "samples",
  "scripts",
  "README.md",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "tsconfig.json",
  "vite.config.ts",
  "vite-pwa-plugin.ts",
  "vitest.config.ts",
  "playwright.config.ts",
  "index.html"
)
$paths = foreach ($item in $items) {
  $candidate = Join-Path $root $item
  if (-not (Test-Path $candidate)) { throw "Missing source item: $item" }
  $candidate
}
Compress-Archive -Path $paths -DestinationPath $sourceZip -CompressionLevel Optimal

$apk = Join-Path $release "material-library-android.apk"
$outputs = @($pwaZip, $sourceZip)
if (Test-Path $apk) { $outputs += $apk }
Get-Item $outputs | Select-Object Name, Length
