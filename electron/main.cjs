/* BOOST PRO — Electron main process (Windows).
 * Only allowlisted HKCU tweaks with per-machine snapshots can currently be applied.
 * Other system, network, service and BCD changes remain blocked pending audit. */
const { app, BrowserWindow, ipcMain, dialog, shell, powerMonitor } = require('electron');
const { execFile, spawn } = require('child_process');
const https = require('https');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tweaksData = require('../shared/tweaks.json');
// Keep existing user snapshots/configuration in the original data directory across the product rename.
app.setName('BOOST PRO');
app.setPath('userData', path.join(app.getPath('appData'), 'nova-fps-optimizer'));
const TWEAKS = Object.fromEntries(tweaksData.tweaks.map(t => [t.id, t]));
// Only these per-user registry tweaks have exact, per-machine snapshots and restores.
const SAFE_REGISTRY_TWEAKS = require('./tweak-snapshot-spec.cjs');
const snapshotPath = (id) => path.join(app.getPath('userData'), 'tweak-snapshots', id + '.json');
const activeTweaks = new Set();
async function captureTweakSnapshot(id) {
  const spec = SAFE_REGISTRY_TWEAKS[id];
  if (!spec) return { ok: false, output: 'Твик не прошёл аудит точного отката.' };
  const encoded = Buffer.from(JSON.stringify(spec), 'utf8').toString('base64');
  const ps = `$spec = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}')) | ConvertFrom-Json
$items = @()
$hive = [Microsoft.Win32.Registry]::CurrentUser
foreach ($x in $spec) {
  if (-not ([string]$x.path).StartsWith('HKCU:\\')) { throw 'Snapshot path outside HKCU is blocked' }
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
  $items += [pscustomobject]@{ path=[string]$x.path; name=[string]$x.name; keyExists=$keyExists; exists=$exists; kind=$kind; value=$value }
}
ConvertTo-Json -InputObject @($items) -Compress -Depth 6`;
  const r = await runPS(ps, 15000);
  if (!r.ok) return r;
  try {
    const snapshot = JSON.parse(r.output);
    const valid = Array.isArray(snapshot) && snapshot.length === spec.length && snapshot.every((item, index) =>
      item && item.path === spec[index].path && item.name === spec[index].name &&
      typeof item.keyExists === 'boolean' && typeof item.exists === 'boolean' &&
      (item.exists
        ? item.kind === spec[index].type && (item.kind === 'DWord' ? Number.isInteger(item.value) : typeof item.value === 'string')
        : item.kind === null && item.value === null)
    );
    if (!valid) return { ok: false, output: 'Исходный тип или структура одного из значений не совпадает с ожидаемой схемой. Изменения не применены.' };
    return { ok: true, snapshot };
  } catch { return { ok: false, output: 'Не удалось разобрать снимок исходных значений: ' + r.output }; }
}
async function restoreTweakSnapshot(id, snapshot) {
  const expected = SAFE_REGISTRY_TWEAKS[id];
  if (!expected || !Array.isArray(snapshot) || snapshot.length !== expected.length) return { ok: false, output: 'Снимок отката повреждён или не соответствует твикy.' };
  const valid = snapshot.every((item, index) => item && item.path === expected[index].path && item.name === expected[index].name && typeof item.exists === 'boolean' && typeof item.keyExists === 'boolean' && (item.exists ? item.kind === expected[index].type && (item.kind === 'DWord' ? Number.isInteger(item.value) : typeof item.value === 'string') : item.kind === null && item.value === null));
  if (!valid) return { ok: false, output: 'Снимок содержит недопустимые параметры. Восстановление заблокировано.' };
  const encoded = Buffer.from(JSON.stringify(snapshot), 'utf8').toString('base64');
  const ps = `$items = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}')) | ConvertFrom-Json
$hive = [Microsoft.Win32.Registry]::CurrentUser
foreach ($x in $items) {
  $sub = ([string]$x.path).Substring(6)
  $key = $hive.OpenSubKey($sub, $true)
  if ($x.keyExists -and -not $key) { $key = $hive.CreateSubKey($sub) }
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
$items | Where-Object { -not $_.keyExists } | Select-Object -ExpandProperty path -Unique | ForEach-Object {
  $sub = ([string]$_).Substring(6)
  $k = $hive.OpenSubKey($sub, $true)
  if ($k) {
    $empty = @($k.GetValueNames()).Count -eq 0 -and @($k.GetSubKeyNames()).Count -eq 0
    $k.Close()
    if ($empty) {
      $split = $sub.LastIndexOf('\\'))
      if ($split -gt 0) {
        $parent = $hive.OpenSubKey($sub.Substring(0, $split), $true)
        if ($parent) { $parent.DeleteSubKey($sub.Substring($split + 1), $false); $parent.Close() }
      } else { $hive.DeleteSubKey($sub, $false) }
    }
  }
}
Write-Output 'Исходные значения реестра восстановлены'`;
  const restored = await runPS(ps, 20000);
  if (!restored.ok) return restored;
  const verified = await captureTweakSnapshot(id);
  if (!verified.ok || JSON.stringify(verified.snapshot) !== JSON.stringify(snapshot)) {
    return { ok: false, output: 'Команда отката завершилась, но контрольное чтение не подтвердило точное восстановление. Снимок сохранён. ' + (verified.output || '') };
  }
  return { ok: true, output: 'Исходные значения восстановлены и проверены.' };
}


const UPDATE_REPOSITORY = 'Qashish16/-';
const UPDATE_API = 'https://api.github.com/repos/' + UPDATE_REPOSITORY + '/releases/latest';
const UPDATE_ALLOWED_HOSTS = new Set(['api.github.com', 'github.com', 'release-assets.githubusercontent.com', 'github-releases.githubusercontent.com', 'objects.githubusercontent.com']);
let updateCheckInFlight = false;

function compareVersions(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map(x => Number.parseInt(x, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map(x => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

function requestHttpsBuffer(rawUrl, maxBytes = 8 * 1024 * 1024, redirects = 4) {
  return new Promise((resolve, reject) => {
    let parsed;
    try { parsed = new URL(rawUrl); } catch { reject(new Error('Ссылка обновления некорректна.')); return; }
    if (parsed.protocol !== 'https:' || !UPDATE_ALLOWED_HOSTS.has(parsed.hostname)) {
      reject(new Error('Источник обновления не входит в список доверенных доменов.'));
      return;
    }
    const req = https.get(parsed, {
      headers: { 'User-Agent': 'BOOST-PRO-Updater', 'Accept': 'application/vnd.github+json' },
      timeout: 120000,
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
        res.resume();
        const next = new URL(res.headers.location, parsed).toString();
        requestHttpsBuffer(next, maxBytes, redirects - 1).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('Сервер обновлений ответил HTTP ' + res.statusCode + '.'));
        return;
      }
      const declared = Number(res.headers['content-length'] || 0);
      if (declared > maxBytes) {
        res.destroy();
        reject(new Error('Файл обновления превышает допустимый размер.'));
        return;
      }
      const chunks = [];
      let total = 0;
      res.on('data', chunk => {
        total += chunk.length;
        if (total > maxBytes) {
          req.destroy(new Error('Файл обновления превышает допустимый размер.'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Истекло время ожидания сервера обновлений.')));
    req.on('error', reject);
  });
}

async function getLatestRelease() {
  const raw = await requestHttpsBuffer(UPDATE_API, 2 * 1024 * 1024);
  let release;
  try { release = JSON.parse(raw.toString('utf8')); }
  catch { throw new Error('Сервер обновлений вернул некорректный ответ.'); }
  if (!release || release.draft || release.prerelease || !/^v?\d+\.\d+\.\d+$/.test(release.tag_name || '')) {
    throw new Error('Последний релиз BOOST PRO не найден или имеет неподдерживаемую версию.');
  }
  return release;
}

async function inspectLatestUpdate() {
  if (!app.isPackaged) return { ok: true, packaged: false, currentVersion: app.getVersion(), available: false, message: 'Проверка обновлений доступна в установленной Windows-версии.' };
  if (process.env.PORTABLE_EXECUTABLE_FILE) {
    return { ok: true, packaged: true, portable: true, currentVersion: app.getVersion(), available: false, message: 'Автоустановка доступна для версии, установленной через Setup. Portable EXE обновляется заменой файла.' };
  }
  if (updateCheckInFlight) return { ok: false, message: 'Проверка обновлений уже выполняется.' };
  updateCheckInFlight = true;
  try {
    const release = await getLatestRelease();
    const version = release.tag_name.replace(/^v/i, '');
    const currentVersion = app.getVersion();
    const setupName = 'BOOST-PRO-Setup-' + version + '.exe';
    const checksumName = setupName + '.sha256';
    const setup = (release.assets || []).find(a => a.name === setupName);
    const checksum = (release.assets || []).find(a => a.name === checksumName);
    if (!setup || !checksum) throw new Error('Релиз найден, но установщик или контрольная SHA-256 сумма отсутствуют.');
    return {
      ok: true, packaged: true, currentVersion, latestVersion: version,
      available: compareVersions(version, currentVersion) > 0,
      releaseUrl: release.html_url, notes: String(release.body || '').slice(0, 12000),
      publishedAt: release.published_at || null,
      assetUrl: setup.browser_download_url, checksumUrl: checksum.browser_download_url,
      assetSize: setup.size,
    };
  } catch (error) {
    return { ok: false, currentVersion: app.getVersion(), message: error.message };
  } finally {
    updateCheckInFlight = false;
  }
}

let win = null;
let gameTimer = null;
let ramTimer = null;

const configPath = () => path.join(app.getPath('userData'), 'nova-fps-config.json');
const DEFAULT_CONFIG = Object.freeze({ autoGameMode: true, autoBoost: true, standbyAutoClean: false, standbyIntervalMin: 5, gameExes: [] });
function loadConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    return { ...DEFAULT_CONFIG, ...(saved && typeof saved === 'object' ? saved : {}) };
  } catch { return { ...DEFAULT_CONFIG }; }
}
function saveConfig(cfg) {
  try { fs.writeFileSync(configPath(), JSON.stringify(cfg, null, 2)); } catch {}
}

// ---------- PowerShell runner ----------
function runPS(command, timeoutMs = 45000) {
  return new Promise((resolve) => {
    const wrapped = `$ErrorActionPreference='Stop'; [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); $OutputEncoding = New-Object System.Text.UTF8Encoding($false); try { ${command}; if ($null -ne $LASTEXITCODE -and $LASTEXITCODE -ne 0) { exit $LASTEXITCODE } } catch { [Console]::Error.WriteLine($_); exit 1 }`;
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', wrapped],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const out = ((stdout || '') + (stderr && err ? '\n' + stderr : '')).trim();
        if (err) resolve({ ok: false, output: (out || err.message || '').trim() });
        else resolve({ ok: true, output: out.slice(-4000) });
      });
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1340, height: 850, minWidth: 1080, minHeight: 680,
    frame: false, backgroundColor: '#07070d',
    title: 'BOOST PRO',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (process.env.VITE_DEV_URL) {
    win.loadURL(process.env.VITE_DEV_URL);
    // win.webContents.openDevTools();
  } else {
    const dist = path.join(__dirname, '..', 'dist', 'index.html');
    win.loadFile(dist);
  }
  // Keep the renderer confined to the local application origin.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    const allowed = process.env.VITE_DEV_URL
      ? (() => { try { return new URL(targetUrl).origin === new URL(process.env.VITE_DEV_URL).origin; } catch { return false; } })()
      : targetUrl.startsWith('file://');
    if (!allowed) event.preventDefault();
  });
  win.webContents.on('did-finish-load', () => { startWatchers(); });
}

// ---------- IPC ----------

ipcMain.handle('updates:check', async () => inspectLatestUpdate());

ipcMain.handle('updates:install', async () => {
  if (!app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE) {
    return { ok: false, message: 'Автоустановка доступна только для установленной версии BOOST PRO.' };
  }
  try {
    const release = await getLatestRelease();
    const version = release.tag_name.replace(/^v/i, '');
    if (compareVersions(version, app.getVersion()) <= 0) return { ok: false, message: 'Установлена последняя версия BOOST PRO.' };
    const setupName = 'BOOST-PRO-Setup-' + version + '.exe';
    const checksumName = setupName + '.sha256';
    const setup = (release.assets || []).find(a => a.name === setupName);
    const checksumAsset = (release.assets || []).find(a => a.name === checksumName);
    if (!setup || !checksumAsset || setup.size < 1000000 || setup.size > 400 * 1024 * 1024) {
      return { ok: false, message: 'Установщик или его контрольная сумма отсутствуют либо имеют недопустимый размер.' };
    }
    if (win) win.webContents.send('updates:progress', { stage: 'download', percent: 0, message: 'Скачивание установщика…' });
    const [installer, checksumBuffer] = await Promise.all([
      requestHttpsBuffer(setup.browser_download_url, 400 * 1024 * 1024),
      requestHttpsBuffer(checksumAsset.browser_download_url, 4096),
    ]);
    if (installer.length !== setup.size) throw new Error('Размер скачанного установщика не совпадает с размером релиза.');
    const checksumText = checksumBuffer.toString('utf8').trim();
    const expectedHash = checksumText.match(/\b([a-f0-9]{64})\b/i)?.[1]?.toLowerCase();
    const namedCorrectly = checksumText.includes(setupName);
    if (!expectedHash || !namedCorrectly) throw new Error('Файл контрольной суммы имеет неверный формат.');
    const actualHash = crypto.createHash('sha256').update(installer).digest('hex');
    if (actualHash !== expectedHash) throw new Error('SHA-256 не совпадает. Установка отменена.');
    const tempDir = path.join(app.getPath('temp'), 'BOOST-PRO-Updates');
    fs.mkdirSync(tempDir, { recursive: true });
    const installerPath = path.join(tempDir, setupName);
    const tempPath = installerPath + '.download';
    fs.writeFileSync(tempPath, installer, { flag: 'w' });
    fs.renameSync(tempPath, installerPath);
    if (win) win.webContents.send('updates:progress', { stage: 'ready', percent: 100, message: 'Проверка пройдена. Запуск установщика…' });
    const child = spawn(installerPath, [], { detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
    setTimeout(() => app.quit(), 500);
    return { ok: true, message: 'Установщик запущен. Следуй инструкциям мастера установки; настройки BOOST PRO сохраняются.' };
  } catch (error) {
    return { ok: false, message: error.message || 'Не удалось установить обновление.' };
  }
});

ipcMain.on('win:minimize', () => win && win.minimize());
ipcMain.on('win:maximize', () => {
  if (!win) return;
  if (win.isMaximized()) win.unmaximize(); else win.maximize();
});
ipcMain.on('win:close', () => win && win.close());

ipcMain.handle('tweak:apply', async (_e, id) => {
  const t = TWEAKS[id];
  if (!t) return { ok: false, output: 'Неизвестный твик.' };
  if (!SAFE_REGISTRY_TWEAKS[id]) return { ok: false, output: 'Твик заблокирован: точный откат исходного состояния ещё не реализован и не прошёл аудит.' };
  if (activeTweaks.has(id)) return { ok: false, output: 'Операция с этим твиком уже выполняется.' };
  activeTweaks.add(id);
  try {
    const file = snapshotPath(id);
    let snapshot;

    // Reuse the first snapshot on every subsequent ON operation. Never overwrite the original baseline.
    if (fs.existsSync(file)) {
      let saved;
      try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch { return { ok: false, output: 'Существующий снимок повреждён. Он сохранён без изменений; применение заблокировано.' }; }
      const valid = saved.version === 1 && saved.id === id && Array.isArray(saved.snapshot) &&
        saved.snapshot.length === SAFE_REGISTRY_TWEAKS[id].length &&
        saved.snapshot.every((item, index) => item && item.path === SAFE_REGISTRY_TWEAKS[id][index].path &&
          item.name === SAFE_REGISTRY_TWEAKS[id][index].name &&
          typeof item.keyExists === 'boolean' && typeof item.exists === 'boolean' &&
          (item.exists ? item.kind === SAFE_REGISTRY_TWEAKS[id][index].type &&
            (item.kind === 'DWord' ? Number.isInteger(item.value) : typeof item.value === 'string')
            : item.kind === null && item.value === null));
      if (!valid) return { ok: false, output: 'Существующий снимок не соответствует схеме. Он сохранён без изменений; применение заблокировано.' };
      snapshot = saved.snapshot;
      const current = await readTweakExpectedState(id);
      if (!current.ok) return { ok: false, output: 'Не удалось прочитать фактическое состояние Windows. Снимок сохранён; изменение заблокировано.' };
      if (current.enabled) return { ok: true, output: 'Параметр уже находится в требуемом состоянии Windows. Повторная запись не выполнялась; исходный снимок сохранён.' };
      const beforeApply = await captureTweakSnapshot(id);
      if (!beforeApply.ok || JSON.stringify(beforeApply.snapshot) !== JSON.stringify(snapshot)) {
        return { ok: false, output: 'После создания снимка параметры были изменены вручную или другой программой. Автоматическое применение остановлено, чтобы не затереть эти изменения. Исходный снимок сохранён.' };
      }
    } else {
      const captured = await captureTweakSnapshot(id);
      if (!captured.ok) return { ok: false, output: 'Изменения не применены: не удалось сохранить исходное состояние. ' + captured.output };
      snapshot = captured.snapshot;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, id, createdAt: new Date().toISOString(), snapshot }, null, 2), { flag: 'wx' });
      fs.renameSync(tmp, file);
    }

    const applied = await runPS(t.apply);
    let verified = false;
    if (applied.ok && t.check && t.expectOn) {
      const checkCommand = '$v = ' + t.check + "; if ($null -eq $v) { Write-Output '__NULL__' } else { Write-Output ([string]$v) }";
      const check = await runPS(checkCommand, 15000);
      verified = check.ok && check.output.trim().split(/\r?\n/).pop() === String(t.expectOn);
    }
    if (!applied.ok || !verified) {
      const restored = await restoreTweakSnapshot(id, snapshot);
      if (restored.ok) fs.unlinkSync(file);
      return {
        ok: false,
        output: 'Твик не прошёл проверку применения. ' + (applied.output || 'Контрольное чтение не совпало с ожидаемым значением.') +
          (restored.ok ? ' Исходные значения восстановлены и проверены.' : ' ВНИМАНИЕ: откат не подтверждён; исходный снимок сохранён. ' + restored.output)
      };
    }
    return { ok: true, output: (applied.output || 'Настройка применена.') + ' Изменение проверено; исходный снимок сохранён.' };
  } catch (error) {
    return { ok: false, output: 'Ошибка безопасного применения: ' + error.message };
  } finally {
    activeTweaks.delete(id);
  }
});

ipcMain.handle('tweak:revert', async (_e, id) => {
  if (!SAFE_REGISTRY_TWEAKS[id]) return { ok: false, output: 'Откат этого твика недоступен: он не прошёл аудит точного восстановления.' };
  if (activeTweaks.has(id)) return { ok: false, output: 'Операция с этим твиком уже выполняется.' };
  activeTweaks.add(id);
  try {
    const file = snapshotPath(id);
    if (!fs.existsSync(file)) return { ok: false, output: 'Снимок исходных настроек не найден. Откат не выполнялся.' };
    let saved;
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch { return { ok: false, output: 'Файл снимка повреждён. Он сохранён для ручной диагностики.' }; }
    if (saved.version !== 1 || saved.id !== id || !Array.isArray(saved.snapshot)) return { ok: false, output: 'Формат снимка не распознан. Файл сохранён.' };
    const current = await readTweakExpectedState(id);
    if (!current.ok) return { ok: false, output: 'Не удалось проверить текущее состояние Windows. Снимок сохранён; откат не выполнялся.' };
    if (!current.enabled) return { ok: false, output: 'Текущее значение уже отличается от состояния, установленного BOOST PRO. Возможно, его изменили вручную или другой программой. Автоматический откат остановлен, снимок сохранён.' };
    const r = await restoreTweakSnapshot(id, saved.snapshot);
    if (r.ok) fs.unlinkSync(file);
    return r;
  } catch (error) {
    return { ok: false, output: 'Ошибка безопасного отката: ' + error.message };
  } finally {
    activeTweaks.delete(id);
  }
});

async function readTweakExpectedState(id) {
  const tweak = TWEAKS[id];
  if (!tweak || !SAFE_REGISTRY_TWEAKS[id] || !tweak.check || tweak.expectOn === undefined) {
    return { ok: false, enabled: false, output: 'Нет проверяемого фактического состояния для этого твика.' };
  }
  const command = '$v = ' + tweak.check + "; if ($null -eq $v) { Write-Output '__NULL__' } else { Write-Output ([string]$v) }";
  const result = await runPS(command, 15000);
  if (!result.ok) return { ok: false, enabled: false, output: result.output };
  const actual = result.output.trim().split(/\\r?\\n/).pop();
  return { ok: true, enabled: actual === String(tweak.expectOn), actual };
}

ipcMain.handle('tweak:states', async () => {
  const states = {};
  for (const id of Object.keys(SAFE_REGISTRY_TWEAKS)) {
    const actual = await readTweakExpectedState(id);
    states[id] = actual.ok && actual.enabled;
  }
  for (const [id, tweak] of Object.entries(TWEAKS)) {
    if (Array.isArray(tweak.serviceNames) && tweak.serviceNames.length) {
      states[id] = tweak.serviceNames.every(name => fs.existsSync(serviceSnapshot(name)));
    }
  }
  return states;
});

// ---------- Real-time stats (poll from renderer every 1s) ----------
ipcMain.handle('stats:get', async () => {
  const ps = `
$cpu = 0; try { $cpu = [math]::Round((Get-Counter '\\Processor(_Total)\\% Processor Time' -SampleInterval 1 -MaxSamples 1).CounterSamples.CookedValue,1) } catch {}
$os = Get-CimInstance Win32_OperatingSystem
$ramTotal = [math]::Round($os.TotalVisibleMemorySize/1MB,2)
$ramFree = [math]::Round($os.FreePhysicalMemory/1MB,2)
$gpuLine = $null; $gpuPct = 0; $gpuTemp = $null
try { $smi = & nvidia-smi --query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total --format=csv,noheader,nounits 2>$null | Select-Object -First 1
  if($smi){ $p=$smi -split ','; $gpuPct=[double]$p[0].Trim(); $gpuTemp=[int]$p[1].Trim(); $gpuLine="NVIDIA $($p[0])% · $($p[1])°C" } } catch {}
if(-not $smi){ try { $v = Get-CimInstance Win32_VideoController | Select-Object -First 1; $gpuLine = $v.Name; if($v.LoadPercentage){$gpuPct=[double]$v.LoadPercentage} } catch {} }
$top = Get-Process | Sort-Object CPU -Descending | Select-Object -First 5 | ForEach-Object { "$($_.ProcessName)|$([math]::Round($_.CPU,1))|$([math]::Round($_.WorkingSet64/1MB))" }
@{ cpu=$cpu; ramUsed=[math]::Round($ramTotal-$ramFree,2); ramTotal=$ramTotal; ramFree=$ramFree;
   gpu=$gpuPct; gpuTemp=$gpuTemp; gpuName=$gpuLine; top=($top -join ';');
   uptime=[math]::Round(((Get-Date)-$os.LastBootUpTime).TotalHours,1) } | ConvertTo-Json -Compress`;
  const r = await runPS(ps, 20000);
  try { return JSON.parse(r.output.split(/\r?\n/).pop()); }
  catch { return { cpu: 0, ramUsed: 0, ramTotal: 0, ramFree: 0, gpu: 0, gpuName: '—', top: '', uptime: 0, error: r.output }; }
});

ipcMain.handle('system:info', async () => {
  const ps = `
$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$gpu = (Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }) -join ' / '
$disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
@{ os=$os.Caption; build=$os.BuildNumber; cpu=$cpu.Name.Trim(); cores=$cpu.NumberOfLogicalProcessors;
   ramGB=[math]::Round($os.TotalVisibleMemorySize/1MB,1); gpu=$gpu; user=$env:USERNAME; isAdmin=$isAdmin;
   diskFreeGB=[math]::Round($disk.FreeSpace/1GB,1); diskTotalGB=[math]::Round($disk.Size/1GB,1) } | ConvertTo-Json -Compress`;
  const r = await runPS(ps, 20000);
  try { return JSON.parse(r.output.split(/\r?\n/).pop()); }
  catch { return { os: os.platform(), isAdmin: false, error: r.output }; }
});

// ---------- Restore point / backups ----------
ipcMain.handle('restore:create', async () => {
  const r = await runPS(`$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator); if (-not $isAdmin) { throw 'Создание точки восстановления Windows требует администратора. Пользовательские твики BOOST PRO уже защищены отдельными снимками точного отката.' }; Enable-ComputerRestore -Drive 'C:\\'; Checkpoint-Computer -Description 'BOOST PRO backup' -RestorePointType 'MODIFY_SETTINGS'; Write-Output 'Точка восстановления BOOST PRO создана'`, 120000);
  return r;
});

ipcMain.handle('backup:registry', async () => {
  const dir = path.join(os.homedir(), 'Documents', 'BOOST-PRO-Backups');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.join(dir, stamp);
  fs.mkdirSync(outDir, { recursive: true });
  const ps = `
$ErrorActionPreference='Stop'
$dir='${outDir.replace(/'/g, "''")}'
$keys=@(
 'HKCU\\Software\\Microsoft\\GameBar',
 'HKCU\\Control Panel\\Mouse',
 'HKCU\\Control Panel\\Keyboard',
 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VisualEffects',
 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Serialize',
 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize')
$exported=@()
foreach($k in $keys){ if(Test-Path ('Registry::'+$k)){ $f=Join-Path $dir (($k -replace '[^A-Za-z0-9]','_')+'.reg'); & reg.exe export $k $f /y | Out-Null; if($LASTEXITCODE -ne 0 -or -not (Test-Path $f)){ throw "Не удалось экспортировать $k" }; $exported += $k } }
[pscustomobject]@{createdAt=(Get-Date).ToString('o');scope='HKCU only';keys=$exported} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $dir 'backup-manifest.json') -Encoding UTF8
Write-Output $dir`;
  const r = await runPS(ps, 60000);
  if (!r.ok) { try { fs.rmSync(outDir, { recursive: true, force: true }); } catch {} return r; }
  const snapshotDir = path.join(app.getPath('userData'), 'tweak-snapshots');
  if (fs.existsSync(snapshotDir)) fs.cpSync(snapshotDir, path.join(outDir, 'tweak-snapshots'), { recursive: true });
  return { ...r, dir: outDir };
});

// ---------- Cleaning ----------
ipcMain.handle('clean:ram', async () => ({
  ok: false,
  output: 'Принудительная очистка Standby/Working Set отключена: Windows управляет памятью самостоятельно. Принудительное вытеснение рабочих наборов может вызвать повторную загрузку данных и микрофризы.'
}));

ipcMain.handle('clean:temp', async () => {
  const ps = `
$ErrorActionPreference='Stop'
$p=$env:TEMP
if (-not $p -or -not (Test-Path -LiteralPath $p)) { throw 'Папка пользовательских временных файлов не найдена' }
$cutoff=(Get-Date).AddDays(-7)
$removed=0; $skipped=0
Get-ChildItem -LiteralPath $p -Force -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt $cutoff } | ForEach-Object {
  try { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction Stop; $removed++ } catch { $skipped++ }
}
Write-Output "Удалено объектов: $removed; пропущено занятых/недоступных: $skipped; очищалась только пользовательская TEMP старше 7 дней"`;
  return runPS(ps, 90000);
});

// ---------- Services ----------
ipcMain.handle('services:list', async () => {
  const ps = `
$names=@('SysMain','WSearch','DiagTrack','dmwappushservice','MapsBroker','RetailDemo','XboxGipSvc','XblGameSave','XboxNetApiSvc','Spooler','WerSvc','Fax','PhoneSvc')
$names | ForEach-Object { $s=Get-Service $_ -ErrorAction SilentlyContinue; if($s){ $d=(Get-CimInstance Win32_Service -Filter "Name='$_'"); [pscustomobject]@{ Name=$_.ToString(); Display=$s.DisplayName; Status=$s.Status.ToString(); StartType=[string]$d.StartMode } } } | ConvertTo-Json -Compress`;
  const r = await runPS(ps, 30000);
  try { const j = JSON.parse(r.output.split(/\r?\n/).pop()); const rows = Array.isArray(j) ? j : [j]; return rows.map(x => ({ ...x, HasSnapshot: fs.existsSync(serviceSnapshot(x.Name)) })); }
  catch { return []; }
});

const MANAGED_SERVICES = new Set(['SysMain','WSearch','DiagTrack','dmwappushservice','MapsBroker','RetailDemo','XboxGipSvc','XblGameSave','XboxNetApiSvc','Spooler','WerSvc','Fax','PhoneSvc']);
const serviceSnapshot = (name) => path.join(app.getPath('userData'), 'service-snapshots', name + '.json');
ipcMain.handle('services:set', async (_event, name, mode) => {
  if (!MANAGED_SERVICES.has(name) || !['disabled','auto','manual','restore'].includes(mode)) return {ok:false,output:'Недопустимая служба или действие.'};
  const snap = serviceSnapshot(name); const dir = path.dirname(snap); fs.mkdirSync(dir,{recursive:true});
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'boost-pro-svc-'));
  const scriptFile = path.join(tmp,'service.ps1'); const resultFile = path.join(tmp,'result.json');
  const cfg = Buffer.from(JSON.stringify({name,mode,snap,resultFile}),'utf8').toString('base64');
  const script = [
    "$ErrorActionPreference='Stop'",
    "$c=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${CFG}')) | ConvertFrom-Json",
    "$n=[string]$c.name; $m=[string]$c.mode; $sp=[string]$c.snap; $rp=[string]$c.resultFile",
    "$svc=Get-CimInstance Win32_Service -Filter \"Name='$n'\"; if(-not $svc){throw 'Service not found'}; $key=\"HKLM:\\SYSTEM\\CurrentControlSet\\Services\\$n\"",
    "if($m -eq 'restore'){ if(-not(Test-Path -LiteralPath $sp)){throw 'Нет снимка исходного состояния'}; $v=Get-Content -LiteralPath $sp -Raw | ConvertFrom-Json; $st=switch($v.StartMode){'Auto'{'Automatic'} 'Manual'{'Manual'} 'Disabled'{'Disabled'} default{'Manual'}}; Set-Service $n -StartupType $st; if($v.DelayedExists){New-ItemProperty -LiteralPath $key -Name DelayedAutoStart -PropertyType DWord -Value ([int]$v.Delayed) -Force | Out-Null}else{Remove-ItemProperty -LiteralPath $key -Name DelayedAutoStart -ErrorAction SilentlyContinue}; $cur=Get-Service $n; if($v.State -eq 'Running' -and $cur.Status -ne 'Running'){Start-Service $n}else{if($v.State -ne 'Running' -and $cur.Status -ne 'Stopped'){Stop-Service $n -ErrorAction Stop}}; Remove-Item -LiteralPath $sp -Force; $msg=\"Исходное состояние $n восстановлено\" } else { if(-not(Test-Path -LiteralPath $sp)){ $reg=Get-ItemProperty -LiteralPath $key; $de=$reg.PSObject.Properties.Name -contains 'DelayedAutoStart'; $dv=if($de){[int]$reg.DelayedAutoStart}else{0}; [pscustomobject]@{StartMode=[string]$svc.StartMode;State=[string]$svc.State;DelayedExists=$de;Delayed=$dv} | ConvertTo-Json | Set-Content -LiteralPath $sp -Encoding UTF8 }; if($m -eq 'disabled'){ $cur=Get-Service $n; if($cur.Status -ne 'Stopped'){Stop-Service $n -ErrorAction Stop}; Set-Service $n -StartupType Disabled; $msg=\"$n отключена; исходные настройки сохранены\" } elseif($m -eq 'auto'){Set-Service $n -StartupType Automatic; if((Get-Service $n).Status -ne 'Running'){Start-Service $n}; $msg=\"$n запущена в режиме Automatic\"} else {Set-Service $n -StartupType Manual; if((Get-Service $n).Status -ne 'Running'){Start-Service $n}; $msg=\"$n запущена в режиме Manual\"} }",
    "$v=Get-CimInstance Win32_Service -Filter \"Name='$n'\"; [pscustomobject]@{ok=$true;output=$msg;Name=$n;Status=[string]$v.State;StartType=[string]$v.StartMode} | ConvertTo-Json -Compress | Set-Content -LiteralPath $rp -Encoding UTF8"
  ].join('\r\n').replace('${CFG}',cfg);
  try {
    fs.writeFileSync(scriptFile,script,'utf8');
    const q = (v) => "'" + String(v).replace(/'/g,"''") + "'";
    const arg = '-NoProfile -ExecutionPolicy Bypass -File "' + scriptFile + '"';
    const outer = 'try{$p=Start-Process powershell.exe -Verb RunAs -Wait -PassThru -ArgumentList ' + q(arg) + '; if($p.ExitCode -ne 0){throw "Elevated process failed"}; Get-Content -LiteralPath ' + q(resultFile) + ' -Raw}catch{[Console]::Error.WriteLine($_.Exception.Message);exit 1}';
    const r = await runPS(outer,180000);
    if(!r.ok) return {ok:false,output:/cancel|отмен/i.test(r.output)?'Запрос UAC отменён; служба не изменена.':'Windows отказала в изменении службы. Нужны учётные данные администратора. '+r.output};
    return JSON.parse(r.output.replace(/^\uFEFF/,'').trim());
  } catch(e) { return {ok:false,output:'Ошибка службы: '+e.message}; }
  finally { try{fs.rmSync(tmp,{recursive:true,force:true});}catch{} }
});

// ---------- Game detection & priority ----------
const KNOWN_GAMES = ['cs2.exe','csgo.exe','valorant.exe','fortniteclient-win64-shipping.exe','apex_legends.exe','r5apex.exe','rocketleague.exe','dota2.exe','leagueoflegends.exe','gta5.exe','redm.exe','fivem.exe','cyberpunk2077.exe','witcher3.exe','baldursgate3.exe','eldenring.exe','callofduty.exe','mw2.exe','warzone.exe','overwatch.exe','ow2.exe','pubg.exe','tslgame.exe','deadbydaylight-win64-shipping.exe','rustclient.exe','arma3.exe','dayz.exe','steam.exe'];

async function detectGames() {
  const cfg = loadConfig();
  const extra = (cfg.gameExes || []).map(x => String(x).toLowerCase());
  const wanted = [...KNOWN_GAMES, ...extra];
  const ps = `Get-Process | Where-Object { $_.Path } | Select-Object -First 400 | ForEach-Object { "$($_.ProcessName)|$($_.Id)|$($_.Path)" }`;
  const r = await runPS(ps, 20000);
  const found = [];
  for (const line of (r.output || '').split(/\r?\n/)) {
    const [name, pid, p] = line.split('|');
    if (!name || !p) continue;
    const exe = p.split('\\').pop().toLowerCase();
    if (wanted.includes(exe)) found.push({ name, pid: +pid, path: p, exe });
  }
  return found;
}

ipcMain.handle('games:detect', async () => detectGames());

ipcMain.handle('games:boost', async (_e, pid) => {
  const gamePid = Number(pid);
  if (!Number.isSafeInteger(gamePid) || gamePid <= 0) return { ok: false, output: 'Некорректный PID процесса.' };
  const ps = `$p=Get-Process -Id ${gamePid} -ErrorAction SilentlyContinue; if(-not $p){ throw 'Процесс игры уже завершён или недоступен' }; $p.PriorityClass='AboveNormal'; Write-Output "Priority set to AboveNormal for $($p.ProcessName); affinity unchanged"`;
  return runPS(ps, 20000);
});

ipcMain.handle('games:addExe', async () => {
  const res = await dialog.showOpenDialog(win, {
    title: 'Выбрать .exe игры', properties: ['openFile'],
    filters: [{ name: 'Games', extensions: ['exe'] }],
  });
  if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
  const cfg = loadConfig();
  cfg.gameExes = [...new Set([...(cfg.gameExes || []), path.basename(res.filePaths[0])])];
  saveConfig(cfg);
  return { ok: true, exe: path.basename(res.filePaths[0]), path: res.filePaths[0] };
});

ipcMain.handle('config:get', () => loadConfig());
ipcMain.handle('config:set', (_e, patch) => {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return loadConfig();
  const next = { ...loadConfig() };
  if (typeof patch.autoGameMode === 'boolean') next.autoGameMode = patch.autoGameMode;
  if (typeof patch.autoBoost === 'boolean') next.autoBoost = patch.autoBoost;
  // Standby cleaning is intentionally disabled; do not persist a misleading ON state.
  if (typeof patch.standbyAutoClean === 'boolean') next.standbyAutoClean = false;
  if (Number.isFinite(patch.standbyIntervalMin)) next.standbyIntervalMin = Math.max(1, Math.min(60, Math.round(patch.standbyIntervalMin)));
  if (Array.isArray(patch.gameExes)) next.gameExes = [...new Set(patch.gameExes.filter(x => typeof x === 'string' && /^[a-z0-9_. -]+\.exe$/i.test(x)).map(x => x.trim()).filter(Boolean))].slice(0, 100);
  saveConfig(next);
  startWatchers();
  return next;
});
ipcMain.handle('backup:openFolder', async (_e, dir) => {
  const expected = path.join(os.homedir(), 'Documents', 'BOOST-PRO-Backups');
  const resolved = path.resolve(String(dir || ''));
  if (!dir || (resolved !== path.resolve(expected) && !resolved.startsWith(path.resolve(expected) + path.sep))) {
    return { ok: false, output: 'Открытие разрешено только для папки резервных копий BOOST PRO.' };
  }
  const error = await shell.openPath(resolved);
  return error ? { ok: false, output: error } : { ok: true, output: 'Папка резервных копий открыта.' };
});

// ---------- Watchers: game auto-boost + RAM auto-clean ----------
function startWatchers() {
  const cfg = loadConfig();
  if (gameTimer) { clearInterval(gameTimer); gameTimer = null; }
  if (ramTimer) { clearInterval(ramTimer); ramTimer = null; }

  if (cfg.autoGameMode) {
    gameTimer = setInterval(async () => {
      try {
        const games = await detectGames();
        if (win) win.webContents.send('games:changed', games);
        if (games.length && cfg.autoBoost) {
          for (const g of games) {
            const ps = `$p=Get-Process -Id ${g.pid} -ErrorAction SilentlyContinue; if($p -and $p.PriorityClass -ne 'AboveNormal'){ $p.PriorityClass='AboveNormal'; Write-Output 'boosted' }`;
            const r = await runPS(ps, 10000);
            if (r.output.includes('boosted') && win) win.webContents.send('log', `[Игра] ${g.name} — приоритет повышен до AboveNormal`);
          }
        }
      } catch {}
    }, 3000);
  }

  // Standby-list auto-cleaning is intentionally not available.
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (gameTimer) clearInterval(gameTimer); if (ramTimer) clearInterval(ramTimer); app.quit(); });
powerMonitor.on('resume', () => { if (win) win.webContents.send('log', '[Система] ПК вышел из сна — мониторинг продолжен'); });
