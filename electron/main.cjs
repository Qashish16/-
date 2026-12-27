/* NOVA FPS Optimizer — Electron main process (Windows)
 * All tweaks are REAL: they execute PowerShell against the registry,
 * power plans (powercfg), services (sc.exe) and BCD.
 * The app manifest requests Administrator rights (see electron-builder config). */
const { app, BrowserWindow, ipcMain, dialog, shell, powerMonitor } = require('electron');
const { execFile, exec } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const tweaksData = require('../shared/tweaks.json');
const TWEAKS = Object.fromEntries(tweaksData.tweaks.map(t => [t.id, t]));

let win = null;
let gameTimer = null;
let ramTimer = null;

const configPath = () => path.join(app.getPath('userData'), 'nova-fps-config.json');
function loadConfig() {
  try { return JSON.parse(fs.readFileSync(configPath(), 'utf8')); } catch { return {}; }
}
function saveConfig(cfg) {
  try { fs.writeFileSync(configPath(), JSON.stringify(cfg, null, 2)); } catch {}
}

// ---------- PowerShell runner ----------
function runPS(command, timeoutMs = 45000) {
  return new Promise((resolve) => {
    const wrapped = `$ErrorActionPreference='Continue'; ${command}`;
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', wrapped],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout, stderr) => {
        const out = ((stdout || '') + (stderr && err ? '\n' + stderr : '')).trim();
        if (err && !stdout) resolve({ ok: false, output: (stderr || err.message || '').trim() });
        else resolve({ ok: !err || !!stdout, output: out.slice(-4000) });
      });
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1340, height: 850, minWidth: 1080, minHeight: 680,
    frame: false, backgroundColor: '#07070d',
    title: 'NOVA FPS Optimizer',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.env.VITE_DEV_URL) {
    win.loadURL(process.env.VITE_DEV_URL);
    // win.webContents.openDevTools();
  } else {
    const dist = path.join(__dirname, '..', 'dist', 'index.html');
    win.loadFile(dist);
  }
  win.webContents.on('did-finish-load', () => { startWatchers(); });
}

// ---------- IPC ----------
ipcMain.on('win:minimize', () => win && win.minimize());
ipcMain.on('win:maximize', () => {
  if (!win) return;
  if (win.isMaximized()) win.unmaximize(); else win.maximize();
});
ipcMain.on('win:close', () => win && win.close());

ipcMain.handle('tweak:apply', async (_e, id) => {
  const t = TWEAKS[id];
  if (!t) return { ok: false, output: 'Unknown tweak: ' + id };
  if (id === 'standby-auto-clean') { const c = loadConfig(); c.standbyAutoClean = true; saveConfig(c); startWatchers(); return { ok: true, output: 'Standby auto-clean enabled (scheduler)' }; }
  const r = await runPS(t.apply);
  return r;
});

ipcMain.handle('tweak:revert', async (_e, id) => {
  const t = TWEAKS[id];
  if (!t) return { ok: false, output: 'Unknown tweak: ' + id };
  if (id === 'standby-auto-clean') { const c = loadConfig(); c.standbyAutoClean = false; saveConfig(c); return { ok: true, output: 'Standby auto-clean disabled' }; }
  const r = await runPS(t.revert);
  return r;
});

ipcMain.handle('tweak:states', async () => {
  const states = {};
  // Run checks in small parallel batches to keep UI snappy.
  const list = tweaksData.tweaks.filter(t => t.check && t.expectOn !== undefined);
  const BATCH = 6;
  for (let i = 0; i < list.length; i += BATCH) {
    const batch = list.slice(i, i + BATCH);
    await Promise.all(batch.map(async (t) => {
      if (t.id === 'standby-auto-clean') { states[t.id] = !!loadConfig().standbyAutoClean; return; }
      const r = await runPS(t.check, 12000);
      const out = (r.output || '').trim();
      states[t.id] = t.expectOn === '1' || t.expectOn === '0' || /^\d+$/.test(t.expectOn)
        ? out.split(/\s+/).pop() === t.expectOn
        : out.toLowerCase().includes(String(t.expectOn).toLowerCase());
    }));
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
  const r = await runPS(`Enable-ComputerRestore -Drive 'C:\\' -ErrorAction SilentlyContinue; Checkpoint-Computer -Description 'NOVA FPS Optimizer backup' -RestorePointType 'MODIFY_SETTINGS'; Write-Output 'Restore point created: NOVA FPS Optimizer backup'`, 120000);
  return r;
});

ipcMain.handle('backup:registry', async () => {
  const dir = path.join(os.homedir(), 'Documents', 'NOVA-FPS-Backups');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.join(dir, stamp);
  const ps = `
$dir='${outDir.replace(/'/g, "''")}'; New-Item -ItemType Directory -Path $dir -Force | Out-Null
$keys=@(
 'HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia',
 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers',
 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power',
 'HKCU\\System\\GameConfigStore',
 'HKCU\\Software\\Microsoft\\GameBar',
 'HKCU\\Control Panel\\Mouse')
foreach($k in $keys){ $f=Join-Path $dir (($k -replace '[^A-Za-z0-9]','_')+'.reg'); reg export $k $f /y | Out-Null }
$svc = Get-Service SysMain,WSearch,DiagTrack,XblGameSave,XboxGipSvc,Spooler -ErrorAction SilentlyContinue | Select-Object Name,Status,StartType
$svc | ConvertTo-Csv -NoTypeInformation | Out-File (Join-Path $dir 'services.csv') -Encoding utf8
Write-Output $dir`;
  const r = await runPS(ps, 60000);
  return { ...r, dir: outDir };
});

// ---------- Cleaning ----------
ipcMain.handle('clean:ram', async () => {
  const ps = `
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public class Mem {
  [DllImport("ntdll.dll")] public static extern int NtSetSystemInformation(int c, IntPtr p, int l);
  public static void PurgeStandby(){ IntPtr p = Marshal.AllocHGlobal(8); Marshal.WriteInt64(p, 3); NtSetSystemInformation(80, p, 8); Marshal.FreeHGlobal(p); }
}
"@
try { [Mem]::PurgeStandby() } catch {}
Get-Process | Where-Object { $_.WorkingSet64 -gt 50MB } | ForEach-Object { try { $_.MinWorkingSet = 1MB } catch {} }
[GC]::Collect(); Write-Output 'Standby list purged, working sets trimmed'`;
  return runPS(ps, 30000);
});

ipcMain.handle('clean:temp', async () => {
  const ps = `
$paths = @($env:TEMP, 'C:\\Windows\\Temp', "$env:LOCALAPPDATA\\Microsoft\\Windows\\INetCache")
foreach($p in $paths){ if(Test-Path $p){ Get-ChildItem $p -Recurse -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue } }
$shader = @("$env:LOCALAPPDATA\\NVIDIA\\DXCache", "$env:LOCALAPPDATA\\D3DSCache", "$env:LOCALAPPDATA\\AMD\\DxCache")
foreach($p in $shader){ if(Test-Path $p){ Remove-Item "$p\\*" -Recurse -Force -ErrorAction SilentlyContinue } }
Clear-DnsClientCache; ipconfig /flushdns | Out-Null
Write-Output 'Temp, shader cache and DNS cleaned'`;
  return runPS(ps, 90000);
});

// ---------- Services ----------
ipcMain.handle('services:list', async () => {
  const ps = `
$names=@('SysMain','WSearch','DiagTrack','dmwappushservice','MapsBroker','RetailDemo','XboxGipSvc','XblGameSave','XboxNetApiSvc','Spooler','WerSvc','Fax','PhoneSvc')
$names | ForEach-Object { $s=Get-Service $_ -ErrorAction SilentlyContinue; if($s){ $d=(Get-CimInstance Win32_Service -Filter "Name='$_'"); [pscustomobject]@{ Name=$_.ToString(); Display=$s.DisplayName; Status=$s.Status.ToString(); StartType=$s.StartType.ToString() } } } | ConvertTo-Json -Compress`;
  const r = await runPS(ps, 30000);
  try { const j = JSON.parse(r.output.split(/\r?\n/).pop()); return Array.isArray(j) ? j : [j]; }
  catch { return []; }
});

ipcMain.handle('services:set', async (_e, name, mode) => {
  // mode: 'disabled' | 'auto' | 'demand'
  const safe = String(name).replace(/[^A-Za-z0-9_.-]/g, '');
  const ps = mode === 'disabled'
    ? `sc.exe config ${safe} start= disabled; net stop ${safe} /y; Write-Output '${safe} disabled'`
    : `sc.exe config ${safe} start= ${mode}; net start ${safe}; Write-Output '${safe} start=${mode}'`;
  return runPS(ps, 30000);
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
  const ps = `$p=Get-Process -Id ${parseInt(pid, 10)} -ErrorAction SilentlyContinue; if($p){ $p.PriorityClass='High'; try{$p.ProcessorAffinity=[IntPtr]::new([math]::Pow(2,[System.Environment]::ProcessorCount)-1)}catch{}; Write-Output "Boosted $($p.ProcessName)" }`;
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
ipcMain.handle('config:set', (_e, patch) => { const c = { ...loadConfig(), ...patch }; saveConfig(c); startWatchers(); return c; });
ipcMain.handle('backup:openFolder', async (_e, dir) => { if (dir) shell.openPath(dir); });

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
            const ps = `$p=Get-Process -Id ${g.pid} -ErrorAction SilentlyContinue; if($p -and $p.PriorityClass -ne 'High'){ $p.PriorityClass='High'; Write-Output 'boosted' }`;
            const r = await runPS(ps, 10000);
            if (r.output.includes('boosted') && win) win.webContents.send('log', `[Игра] ${g.name} — приоритет повышен до High`);
          }
        }
      } catch {}
    }, 3000);
  }

  if (cfg.standbyAutoClean) {
    const everyMin = Math.max(1, cfg.standbyIntervalMin || 5);
    ramTimer = setInterval(async () => {
      const r = await runPS(`Add-Type -TypeDefinition "using System; using System.Runtime.InteropServices; public class M2 { [DllImport(\\"ntdll.dll\\")] public static extern int NtSetSystemInformation(int c, IntPtr p, int l); public static void P(){ var h=Marshal.AllocHGlobal(8); Marshal.WriteInt64(h,3); NtSetSystemInformation(80,h,8); Marshal.FreeHGlobal(h); } }"; try{[M2]::P()}catch{}; Write-Output 'Standby cleaned (auto)'`, 20000);
      if (win) win.webContents.send('log', `[RAM] ${r.output || 'Standby очищен автоматически'}`);
    }, everyMin * 60 * 1000);
  }
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (gameTimer) clearInterval(gameTimer); if (ramTimer) clearInterval(ramTimer); app.quit(); });
powerMonitor.on('resume', () => { if (win) win.webContents.send('log', '[Система] ПК вышел из сна — мониторинг продолжен'); });
