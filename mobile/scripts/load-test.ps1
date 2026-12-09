param([ValidateRange(120,7200)][int]$DurationSeconds = 7200)
$ErrorActionPreference = 'Stop'
# Keep only this test invocation awake; no persisted power settings are changed.
if (-not ('HostelBiteLoadPower' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class HostelBiteLoadPower {
  [DllImport("kernel32.dll")]
  public static extern uint SetThreadExecutionState(uint flags);
}
'@
}
$previousDuration = $env:HB_LOAD_SECONDS
try {
  if ([HostelBiteLoadPower]::SetThreadExecutionState([uint32]2147483649) -eq 0) {
    throw 'Unable to keep the local test awake.'
  }
  $env:HB_LOAD_SECONDS = [string]$DurationSeconds
  Push-Location (Join-Path $PSScriptRoot '..')
  try {
    & npm.cmd run test:load:postgres
    $testExitCode = $LASTEXITCODE
  } finally { Pop-Location }
} finally {
  [void][HostelBiteLoadPower]::SetThreadExecutionState([uint32]2147483648)
  $env:HB_LOAD_SECONDS = $previousDuration
}
exit $testExitCode
