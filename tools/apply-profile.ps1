# NOVA FPS Optimizer — CLI profile application is intentionally disabled.
# Direct PowerShell execution bypassed the application's per-tweak snapshot store.
# Use the Windows GUI, which captures and validates an individual snapshot before
# changing any supported HKCU registry value.
[CmdletBinding()]
param(
  [ValidateSet('ultra','competitive','balanced','laptop')]
  [string]$Profile = 'competitive'
)
$ErrorActionPreference = 'Stop'
Write-Error "CLI-применение профилей отключено: оно обходило механизм точного снимка и отката. Используйте GUI NOVA FPS Optimizer."
exit 1
