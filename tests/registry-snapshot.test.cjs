const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');

test('Windows registry snapshot restores original values and removes newly created empty keys', {
  skip: process.platform !== 'win32',
}, () => {
  const script = String.raw`
$ErrorActionPreference = 'Stop'
$id = [guid]::NewGuid().ToString('N')
$root = 'HKCU:\Software\NOVA-FPS-Optimizer-Tests'
$existingPath = $root + '\Existing-' + $id
$newPath = $root + '\New-' + $id
try {
  New-Item -Path $existingPath -Force | Out-Null
  New-ItemProperty -LiteralPath $existingPath -Name 'DwordValue' -Value 42 -PropertyType DWord -Force | Out-Null
  New-ItemProperty -LiteralPath $existingPath -Name 'StringValue' -Value 'original' -PropertyType String -Force | Out-Null

  $spec = @(
    [pscustomobject]@{ path=$existingPath; name='DwordValue'; type='DWord' },
    [pscustomobject]@{ path=$existingPath; name='StringValue'; type='String' },
    [pscustomobject]@{ path=$existingPath; name='WasMissing'; type='DWord' },
    [pscustomobject]@{ path=$newPath; name='CreatedLater'; type='String' }
  )

  $snapshot = @()
  foreach ($x in $spec) {
    $key = Get-Item -LiteralPath $x.path -ErrorAction SilentlyContinue
    $exists = $false; $value = $null; $kind = $null
    if ($key) {
      try {
        $kind = $key.GetValueKind([string]$x.name).ToString()
        $value = $key.GetValue([string]$x.name, $null, [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        $exists = $true
      } catch {}
    }
    $snapshot += [pscustomobject]@{ path=$x.path; name=$x.name; keyExists=[bool]($null -ne $key); exists=$exists; kind=$kind; value=$value }
  }

  New-ItemProperty -LiteralPath $existingPath -Name 'DwordValue' -Value 99 -PropertyType DWord -Force | Out-Null
  Remove-ItemProperty -LiteralPath $existingPath -Name 'StringValue' -ErrorAction Stop
  New-ItemProperty -LiteralPath $existingPath -Name 'WasMissing' -Value 7 -PropertyType DWord -Force | Out-Null
  New-Item -Path $newPath -Force | Out-Null
  New-ItemProperty -LiteralPath $newPath -Name 'CreatedLater' -Value 'changed' -PropertyType String -Force | Out-Null
  New-ItemProperty -LiteralPath $existingPath -Name 'UnrelatedValue' -Value 'keep' -PropertyType String -Force | Out-Null

  foreach ($x in $snapshot) {
    if ($x.exists) {
      New-Item -Path $x.path -Force | Out-Null
      New-ItemProperty -LiteralPath $x.path -Name $x.name -Value $x.value -PropertyType $x.kind -Force -ErrorAction Stop | Out-Null
    } else {
      Remove-ItemProperty -LiteralPath $x.path -Name $x.name -ErrorAction SilentlyContinue
    }
  }
  $snapshot | Where-Object { -not $_.keyExists } | Select-Object -ExpandProperty path -Unique | ForEach-Object {
    $k = Get-Item -LiteralPath $_ -ErrorAction SilentlyContinue
    if ($k -and @($k.GetValueNames()).Count -eq 0 -and @(Get-ChildItem -LiteralPath $_ -ErrorAction SilentlyContinue).Count -eq 0) {
      Remove-Item -LiteralPath $_ -Force -ErrorAction SilentlyContinue
    }
  }

  $key = Get-Item -LiteralPath $existingPath
  if ($key.GetValue('DwordValue') -ne 42 -or $key.GetValueKind('DwordValue').ToString() -ne 'DWord') { throw ('DWORD original value/type was not restored; actual value=' + [string]$key.GetValue('DwordValue') + '; actual type=' + $key.GetValueKind('DwordValue').ToString()) }
  if ($key.GetValue('StringValue') -ne 'original' -or $key.GetValueKind('StringValue').ToString() -ne 'String') { throw 'String original value/type was not restored' }
  if ($key.GetValueNames() -contains 'WasMissing') { throw 'Previously absent value was not removed' }
  if ($key.GetValue('UnrelatedValue') -ne 'keep') { throw 'Unrelated value was unexpectedly changed' }
  if (Test-Path -LiteralPath $newPath) { throw 'Newly created empty registry key was not removed' }
  Write-Output 'REGISTRY_SNAPSHOT_RESTORE_OK'
} finally {
  Remove-Item -LiteralPath $existingPath -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $newPath -Recurse -Force -ErrorAction SilentlyContinue
  $rootKey = Get-Item -LiteralPath $root -ErrorAction SilentlyContinue
  if ($rootKey -and @($rootKey.GetValueNames()).Count -eq 0 -and @(Get-ChildItem -LiteralPath $root -ErrorAction SilentlyContinue).Count -eq 0) { Remove-Item -LiteralPath $root -Force -ErrorAction SilentlyContinue }
}
`;
  const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
  });
  assert.match(output, /REGISTRY_SNAPSHOT_RESTORE_OK/);
});
