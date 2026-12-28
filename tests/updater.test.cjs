const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const main = fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.cjs'), 'utf8');
const preload = fs.readFileSync(path.join(__dirname, '..', 'electron', 'preload.cjs'), 'utf8');
const renderer = fs.readFileSync(path.join(__dirname, '..', 'src', 'main.js'), 'utf8');
const workflow = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'windows-build.yml'), 'utf8');

test('updater is exposed only through narrow IPC methods', () => {
  assert.match(main, /ipcMain\.handle\('updates:check'/);
  assert.match(main, /ipcMain\.handle\('updates:install'/);
  assert.match(preload, /checkForUpdates: \(\) => ipcRenderer\.invoke\('updates:check'\)/);
  assert.match(preload, /installUpdate: \(\) => ipcRenderer\.invoke\('updates:install'\)/);
});

test('updater restricts HTTPS hosts and verifies installer checksum and size', () => {
  assert.match(main, /parsed\.protocol !== 'https:'/);
  assert.match(main, /UPDATE_ALLOWED_HOSTS/);
  assert.match(main, /installer\.length !== setup\.size/);
  assert.match(main, /crypto\.createHash\('sha256'\)/);
  assert.match(main, /actualHash !== expectedHash/);
});

test('portable build is not silently overwritten by the installer updater', () => {
  assert.match(main, /process\.env\.PORTABLE_EXECUTABLE_FILE/);
  assert.match(main, /Автоустановка доступна только для установленной версии/);
});

test('renderer exposes Russian update control and startup check', () => {
  assert.match(renderer, /id="update-btn"/);
  assert.match(renderer, /setTimeout\(\(\) => checkForUpdates\(false\), 8000\)/);
  assert.match(renderer, /Скачать и установить/);
});

test('tagged release workflow creates setup checksum asset for updater', () => {
  assert.match(workflow, /push:\s*\n\s*tags:/);
  assert.match(workflow, /Get-FileHash \$setup -Algorithm SHA256/);
  assert.match(workflow, /\.sha256/);
  assert.match(workflow, /gh release create/);
});


test('BOOST PRO ships as one edition without a separate PRO mode or activation gate', () => {
  assert.match(renderer, /BOOST PRO/);
  assert.doesNotMatch(renderer, /id="pro-badge"|Активация PRO|openLicenseModal/);
});
