# NOVA FPS Optimizer — CLI применение профилей (от Администратора)
# Пример: powershell -ExecutionPolicy Bypass -File .\tools\apply-profile.ps1 -Profile ultra
#           powershell -ExecutionPolicy Bypass -File .\tools\apply-profile.ps1 -Profile competitive -Revert
param(
  [ValidateSet('ultra','competitive','balanced','laptop')]
  [string]$Profile = 'ultra',
  [switch]$Revert
)
$ErrorActionPreference = 'Continue'
$data = Get-Content (Join-Path $PSScriptRoot '..\shared\tweaks.json') -Raw | ConvertFrom-Json
$ids = $data.profiles.$Profile.tweaks
Write-Host "NOVA FPS: профиль '$Profile' ($($ids.Count) твиков) $(if($Revert){'ОТКАТ'}else{'ПРИМЕНЕНИЕ'})" -ForegroundColor Cyan
foreach ($id in $ids) {
  $t = $data.tweaks | Where-Object { $_.id -eq $id }
  if (-not $t) { continue }
  Write-Host "  -> $($t.title)" -ForegroundColor Gray
  if ($Revert) { Invoke-Expression $t.revert } else { Invoke-Expression $t.apply }
}
Write-Host "Готово. Рекомендуется перезагрузка для полного эффекта." -ForegroundColor Green
