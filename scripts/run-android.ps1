$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$nodeScripts = Join-Path $projectRoot ".nodeenv\Scripts"
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"

if (-not (Test-Path $nodeScripts)) {
  throw "Khong tim thay .nodeenv\Scripts. Hay tao nodeenv truoc."
}

$javaHome = $env:JAVA_HOME
if (-not $javaHome -or -not (Test-Path $javaHome)) {
  $adoptiumDir = "C:\Program Files\Eclipse Adoptium"
  if (Test-Path $adoptiumDir) {
    $javaHome = (Get-ChildItem $adoptiumDir -Directory | Sort-Object Name -Descending | Select-Object -First 1).FullName
  }
}

if (-not $javaHome -or -not (Test-Path $javaHome)) {
  throw "Khong tim thay JDK. Dat JAVA_HOME hoac cai Eclipse Adoptium."
}

$androidHome = $env:ANDROID_HOME
if (-not $androidHome -or -not (Test-Path $androidHome)) {
  $candidate = Join-Path $env:LOCALAPPDATA "Android\Sdk"
  if (Test-Path $candidate) {
    $androidHome = $candidate
  }
}

if (-not $androidHome -or -not (Test-Path $androidHome)) {
  throw "Khong tim thay Android SDK. Dat ANDROID_HOME hoac cai Android Studio SDK."
}

$cmd = @(
  "set JAVA_HOME=$javaHome",
  "set ANDROID_HOME=$androidHome",
  "set NDK_HOME=%ANDROID_HOME%\ndk-bundle",
  "set PATH=%JAVA_HOME%\bin;%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\cmdline-tools\latest\bin;$nodeScripts;$cargoBin;%PATH%",
  "cd /d $projectRoot",
  "npm run android:dev"
) -join " && "

cmd /d /s /c $cmd
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}
