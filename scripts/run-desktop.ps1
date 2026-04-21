$ErrorActionPreference = "Stop"

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$vsDevCmd = "C:\BuildTools\Common7\Tools\VsDevCmd.bat"
$nodeScripts = Join-Path $projectRoot ".nodeenv\Scripts"
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"

if (-not (Test-Path $vsDevCmd)) {
  throw "Khong tim thay VsDevCmd.bat tai $vsDevCmd"
}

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

$cmd = @(
  "call `"$vsDevCmd`" -host_arch=x64 -arch=x64",
  "set JAVA_HOME=$javaHome",
  "set PATH=%JAVA_HOME%\bin;$nodeScripts;$cargoBin;%PATH%",
  "cd /d $projectRoot",
  "npm run desktop:dev"
) -join " && "

cmd /d /s /c $cmd
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}
