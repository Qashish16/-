const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');

test('Windows registry snapshot restores original values and removes newly created empty keys', {
  skip: process.platform !== 'win32',
}, () => {
  const script = String.raw`$ErrorActionPreference = 'Stop'
$id = [guid]::NewGuid().ToString('N')
$root = 'HKCU:\Software\NOVA-FPS-Optimizer-Tests'
$existingPath = $root + '\Existing-' + $id
$newPath = $root + '\New-' + $id
$hive = [Microsoft.Win32.Registry]::CurrentUser
$existingSub = $existingPath.Substring(6)
$newSub = $newPath.Substring(6)
try {
  $key = $hive.CreateSubKey($existingSub)
  $key.SetValue('DwordValue', 42, [Microsoft.Win32.RegistryValueKind]::DWord)
  $key.SetValue('StringValue', 'original', [Microsoft.Win32.RegistryValueKind]::String)
  $key.Close()
  $spec = @(
    [pscustomobject]@{ path=$existingPath; name='DwordValue'; type='DWord' },
    [pscustomobject]@{ path=$existingPath; name='StringValue'; type='String' },
    [pscustomobject]@{ path=$existingPath; name='WasMissing'; type='DWord' },
    [pscustomobject]@{ path=$newPath; name='CreatedLater'; type='String' }
  )
  $snapshot = @()
  foreach ($x in $spec) {
    $sub = ([string]$x.path).Substring(6)
    $key = $hive.OpenSubKey($sub, $false)
    $keyExists = $null -ne $key
    $exists = $false; $value = $null; $kind = $null
    if ($key) {
      try {
        $kind = $key.GetValueKind([string]$x.name).ToString()
        $value = $key.GetValue([string]$x.name)
        $exists = $true
      } catch {}
      finally { $key.Close() }
    }
    $snapshot += [pscustomobject]@{ path=$x.path; name=$x.name; keyExists=$keyExists; exists=$exists; kind=$kind; value=$value }
  }
  $snapshot = ConvertFrom-Json (ConvertTo-Json -InputObject @($snapshot) -Compress -Depth 6)
  $key = $hive.OpenSubKey($existingSub, $true)
  $key.SetValue('DwordValue', 99, [Microsoft.Win32.RegistryValueKind]::DWord)
  $key.DeleteValue('StringValue', $false)
  $key.SetValue('WasMissing', 7, [Microsoft.Win32.RegistryValueKind]::DWord)
  $key.SetValue('UnrelatedValue', 'keep', [Microsoft.Win32.RegistryValueKind]::String)
  $key.Close()
  $key = $hive.CreateSubKey($newSub)
  $key.SetValue('CreatedLater', 'changed', [Microsoft.Win32.RegistryValueKind]::String)
  $key.Close()
  foreach ($x in $snapshot) {
    $sub = ([string]$x.path).Substring(6)
    $key = $hive.OpenSubKey($sub, $true)
    if ($x.exists) {
      if (-not $key) { $key = $hive.CreateSubKey($sub) }
      $kind = [Enum]::Parse([Microsoft.Win32.RegistryValueKind], [string]$x.kind)
      $restoreValue = if ($kind -eq [Microsoft.Win32.RegistryValueKind]::DWord) { [int]$x.value } else { [string]$x.value }
      $key.SetValue([string]$x.name, $restoreValue, $kind)
    } elseif ($key) {
      $key.DeleteValue([string]$x.name, $false)
    }
    if ($key) { $key.Close() }
  }
  $snapshot | Where-Object { -not $_.keyExists } | Select-Object -ExpandProperty path -Unique | ForEach-Object {
    $sub = ([string]$_).Substring(6)
    $k = $hive.OpenSubKey($sub, $true)
    if ($k) {
      $empty = @($k.GetValueNames()).Count -eq 0 -and @($k.GetSubKeyNames()).Count -eq 0
      $k.Close()
      if ($empty) {
        $split = $sub.LastIndexOf('\')
        if ($split -gt 0) {
          $parent = $hive.OpenSubKey($sub.Substring(0, $split), $true)
          if ($parent) { $parent.DeleteSubKey($sub.Substring($split + 1), $false); $parent.Close() }
        } else { $hive.DeleteSubKey($sub, $false) }
      }
    }
  }
  $key = $hive.OpenSubKey($existingSub, $false)
  if ($key.GetValue('DwordValue') -ne 42 -or $key.GetValueKind('DwordValue').ToString() -ne 'DWord') { throw 'DWORD original value/type was not restored' }
  if ($key.GetValue('StringValue') -ne 'original' -or $key.GetValueKind('StringValue').ToString() -ne 'String') { throw 'String original value/type was not restored' }
  if ($key.GetValueNames() -contains 'WasMissing') { throw 'Previously absent value was not removed' }
  if ($key.GetValue('UnrelatedValue') -ne 'keep') { throw 'Unrelated value was unexpectedly changed' }
  $key.Close()
  if ($hive.OpenSubKey($newSub, $false)) { throw 'Newly created empty registry key was not removed' }
  Write-Output 'REGISTRY_SNAPSHOT_RESTORE_OK'
} finally {
  $hive.DeleteSubKeyTree($existingSub, $false)
  $hive.DeleteSubKeyTree($newSub, $false)
  $rootSub = 'Software\NOVA-FPS-Optimizer-Tests'
  $rootKey = $hive.OpenSubKey($rootSub, $true)
  if ($rootKey) {
    $empty = @($rootKey.GetValueNames()).Count -eq 0 -and @($rootKey.GetSubKeyNames()).Count -eq 0
    $rootKey.Close()
    if ($empty) { $hive.DeleteSubKeyTree($rootSub, $false) }
  }
}`;
  const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
  });
  assert.match(output, /REGISTRY_SNAPSHOT_RESTORE_OK/);
});
