param(
  [string]$VersionName = "1.2.0",
  [int]$VersionCode = 3
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$toolRoot = Join-Path $root ".android-build"
$jdk = Join-Path $toolRoot "jdk"
$sdk = Join-Path $toolRoot "sdk"
$buildTools = Join-Path $sdk "build-tools\34.0.0"
$androidJar = Join-Path $sdk "platforms\android-34\android.jar"
$aapt2 = Join-Path $buildTools "aapt2.exe"
$zipalign = Join-Path $buildTools "zipalign.exe"
$d8 = Join-Path $buildTools "d8.bat"
$apksigner = Join-Path $buildTools "apksigner.bat"
$javac = Join-Path $jdk "bin\javac.exe"
$jarTool = Join-Path $jdk "bin\jar.exe"
$keytool = Join-Path $jdk "bin\keytool.exe"

foreach ($required in @($aapt2, $zipalign, $d8, $apksigner, $javac, $jarTool, $keytool, $androidJar)) {
  if (-not (Test-Path $required)) {
    throw "Android build tool is missing: $required. Run .android-build/setup.mjs and install the SDK packages first."
  }
}

$python = if ($env:MATERIAL_LIBRARY_PYTHON) { $env:MATERIAL_LIBRARY_PYTHON } else { "python" }
if (-not (Get-Command $python -ErrorAction SilentlyContinue)) {
  throw "Python is required for the small DEX-insertion helper. Set MATERIAL_LIBRARY_PYTHON to its executable."
}

$dist = Join-Path $root "dist"
if (-not (Test-Path (Join-Path $dist "index.html"))) {
  throw "dist/index.html is missing. Run 'pnpm build' first."
}

$env:JAVA_HOME = $jdk
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:PATH = "$jdk\bin;$buildTools;$env:PATH"

$build = Join-Path $toolRoot "apk-build"
if (Test-Path $build) {
  $resolvedBuild = (Resolve-Path $build).Path
  $expectedBuild = Join-Path $root ".android-build\apk-build"
  if ($resolvedBuild -ne $expectedBuild) { throw "Unexpected build directory: $resolvedBuild" }
  Remove-Item -LiteralPath $resolvedBuild -Recurse -Force
}
$assets = Join-Path $build "assets"
$classes = Join-Path $build "classes"
$dexDir = Join-Path $build "dex"
New-Item -ItemType Directory -Force -Path $assets, $classes, $dexDir | Out-Null
Copy-Item -LiteralPath $dist -Destination (Join-Path $assets "www") -Recurse

Write-Host "[1/7] aapt2 compile resources"
$resZip = Join-Path $build "resources.zip"
& $aapt2 compile --dir (Join-Path $root "android\res") -o $resZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed ($LASTEXITCODE)" }

Write-Host "[2/7] aapt2 link manifest, resources and bundled web assets"
$baseApk = Join-Path $build "base.apk"
& $aapt2 link `
  -o $baseApk `
  -I $androidJar `
  --manifest (Join-Path $root "android\AndroidManifest.xml") `
  -R $resZip `
  -A $assets `
  --min-sdk-version 26 `
  --target-sdk-version 34 `
  --version-code $VersionCode `
  --version-name $VersionName `
  --auto-add-overlay
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed ($LASTEXITCODE)" }

Write-Host "[3/7] javac MainActivity"
$mainActivity = Join-Path $root "android\java\com\materiallibrary\app\MainActivity.java"
# -parameters keeps real names in MethodParameters; D8 8.2 otherwise hits a null
# parameter name on javac 21's anonymous-class output.
& $javac -encoding UTF-8 -source 8 -target 8 -parameters -bootclasspath $androidJar -classpath $androidJar -d $classes $mainActivity
if ($LASTEXITCODE -ne 0) { throw "javac failed ($LASTEXITCODE)" }

Write-Host "[4/7] D8 dex and merge into APK"
$classesJar = Join-Path $build "classes.jar"
& $jarTool cf $classesJar -C $classes .
if ($LASTEXITCODE -ne 0) { throw "jar failed ($LASTEXITCODE)" }
& $d8 --lib $androidJar --min-api 26 --output $dexDir $classesJar
if ($LASTEXITCODE -ne 0) { throw "d8 failed ($LASTEXITCODE)" }
$unalignedApk = Join-Path $build "unaligned.apk"
& $python (Join-Path $PSScriptRoot "android_add_dex.py") $baseApk $unalignedApk $dexDir
if ($LASTEXITCODE -ne 0) { throw "DEX insertion failed ($LASTEXITCODE)" }

Write-Host "[5/7] zipalign"
$alignedApk = Join-Path $build "aligned.apk"
& $zipalign -f -p 4 $unalignedApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed ($LASTEXITCODE)" }

Write-Host "[6/7] sign APK"
$keystore = Join-Path $toolRoot "material-library-signing.jks"
if (-not (Test-Path $keystore)) {
  & $keytool -genkeypair -keystore $keystore -storetype PKCS12 -alias material-library `
    -keyalg RSA -keysize 2048 -validity 10000 `
    -storepass material-library -keypass material-library `
    -dname "CN=Material Library, OU=Personal, O=Material Library, L=Local, ST=Local, C=CN"
  if ($LASTEXITCODE -ne 0) { throw "keytool failed ($LASTEXITCODE)" }
}
$releaseDir = Join-Path $root "release"
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
$finalApk = Join-Path $releaseDir "material-library-android.apk"
& $apksigner sign --ks $keystore --ks-key-alias material-library `
  --ks-pass pass:material-library --key-pass pass:material-library `
  --out $finalApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed ($LASTEXITCODE)" }

Write-Host "[7/7] verify signature and manifest"
& $apksigner verify --verbose --print-certs $finalApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed ($LASTEXITCODE)" }
& $aapt2 dump badging $finalApk | Select-String -Pattern "^package:|^sdkVersion:|^targetSdkVersion:|^application-label:|^launchable-activity:|^application-icon-"

Get-Item $finalApk | Select-Object Name, Length, LastWriteTime
