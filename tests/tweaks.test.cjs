const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'shared', 'tweaks.json'), 'utf8'));
const snapshotSpec = require(path.join(root, 'electron', 'tweak-snapshot-spec.cjs'));

test('tweak IDs are unique and every tweak has explicit status', () => {
  const ids = data.tweaks.map(t => t.id);
  assert.equal(new Set(ids).size, ids.length, 'duplicate tweak IDs');
  for (const tweak of data.tweaks) {
    assert.ok(tweak.id && tweak.title && tweak.apply && tweak.revert && tweak.check);
    assert.ok(['ready', 'disabled'].includes(tweak.status), `invalid status: ${tweak.id}`);
    if (tweak.status === 'disabled') assert.ok(tweak.statusReason, `missing block reason: ${tweak.id}`);
  }
});

test('enabled registry tweaks have exact HKCU snapshots; service toggles use service snapshots', () => {
  const serviceIds = data.tweaks.filter(t => Array.isArray(t.serviceNames) && t.serviceNames.length).map(t => t.id).sort();
  const readyIds = data.tweaks.filter(t => t.status === 'ready').map(t => t.id).sort();
  assert.deepEqual(readyIds, [...Object.keys(snapshotSpec), ...serviceIds].sort());
  for (const id of serviceIds) {
    const tweak = data.tweaks.find(t => t.id === id);
    assert.equal(tweak.category, 'services');
    assert.ok(tweak.serviceNames.length > 0);
  }
  for (const [id, entries] of Object.entries(snapshotSpec)) {
    assert.ok(entries.length > 0, `empty snapshot spec: ${id}`);
    for (const entry of entries) {
      assert.match(entry.path, /^HKCU:\\+/);
      assert.ok(entry.name);
      assert.ok(['String', 'DWord'].includes(entry.type));
    }
  }
});

test('every enabled tweak apply command matches its exact snapshot specification', () => {
  const byId = Object.fromEntries(data.tweaks.map(t => [t.id, t]));
  for (const [id, entries] of Object.entries(snapshotSpec)) {
    const command = byId[id].apply;
    const declaredNames = [...command.matchAll(/-Name '([^']+)'/g)].map(match => match[1]).sort();
    const snapshotNames = entries.map(entry => entry.name).sort();
    assert.deepEqual(declaredNames, snapshotNames, `snapshot fields do not match apply command: ${id}`);
    for (const entry of entries) assert.ok(command.includes(entry.path), `missing registry path in apply command: ${id} / ${entry.path}`);
  }
});

test('profiles reference only enabled tweaks', () => {
  const byId = Object.fromEntries(data.tweaks.map(t => [t.id, t]));
  for (const [profileId, profile] of Object.entries(data.profiles)) {
    assert.ok(profile.tweaks.length > 0, `empty profile: ${profileId}`);
    for (const id of profile.tweaks) {
      assert.ok(byId[id], `unknown tweak in ${profileId}: ${id}`);
      assert.equal(byId[id].status, 'ready', `blocked tweak in profile ${profileId}: ${id}`);
    }
  }
});

test('snapshot allowlist contains no machine-wide or network settings', () => {
  for (const entries of Object.values(snapshotSpec)) {
    for (const entry of entries) {
      assert.ok(entry.path.startsWith('HKCU:'), 'only current-user settings are allowed');
      assert.doesNotMatch(entry.path, /Tcpip|Services|ControlSet|Policies/i);
    }
  }
});


test('Windows app and installer are usable without administrator rights', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.build.win.requestedExecutionLevel, 'asInvoker');
  assert.equal(pkg.build.nsis.perMachine, false);
  assert.equal(pkg.build.nsis.allowElevation, false);
});


const mainSource = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
const uiSource = fs.readFileSync(path.join(root, 'src', 'main.js'), 'utf8');

test('reapplying a tweak reuses its first snapshot instead of rejecting or overwriting it', () => {
  assert.match(mainSource, /Reuse the first snapshot on every subsequent ON operation/);
  assert.match(mainSource, /if \(fs\.existsSync\(file\)\)[\s\S]*snapshot = saved\.snapshot/);
  assert.doesNotMatch(mainSource, /Для этого твика уже существует снимок/);
});

test('tweak apply is verified against the expected registry value', () => {
  assert.match(mainSource, /Контрольное чтение не совпало с ожидаемым значением/);
  assert.match(mainSource, /String\(t\.expectOn\)/);
});

test('rollback is read back and compared with the exact original snapshot', () => {
  assert.match(mainSource, /JSON\.stringify\(verified\.snapshot\) !== JSON\.stringify\(snapshot\)/);
  assert.match(mainSource, /точное восстановление/);
  assert.ok(mainSource.includes("LastIndexOf('\\\\')"));
});

test('service list reads startup mode from Win32_Service and every service row is bound', () => {
  assert.match(mainSource, /StartType=\[string\]\$d\.StartMode/);
  assert.match(uiSource, /\$\$\('\[data-svc-enable\]'\)/);
  assert.match(uiSource, /\$\$\('\[data-svc-restore\]'\)/);
  assert.match(uiSource, /\['Auto', 'Automatic'\]\.includes\(s\.StartType\)/);
});

test('unreviewed tweaks are rendered as locked labels, not fake clickable switches', () => {
  assert.match(uiSource, /const control = ready/);
  assert.match(uiSource, /НЕДОСТУПНО/);
});

test('monitoring defaults match the UI defaults', () => {
  assert.match(mainSource, /DEFAULT_CONFIG = Object\.freeze\(\{ autoGameMode: true, autoBoost: true/);
});


test('toggle state is read from live Windows registry values, not snapshot-file existence', () => {
  assert.match(mainSource, /async function readTweakExpectedState/);
  assert.match(mainSource, /states\[id\] = actual\.ok && actual\.enabled/);
  assert.doesNotMatch(mainSource, /states\[id\] = fs\.existsSync\(snapshotPath\(id\)\)/);
});

test('reapply and rollback refuse to overwrite changes made outside BOOST PRO', () => {
  assert.match(mainSource, /параметры были изменены вручную или другой программой/);
  assert.match(mainSource, /Автоматический откат остановлен, снимок сохранён/);
  assert.match(mainSource, /Параметр уже находится в требуемом состоянии Windows/);
});

test('renderer trusts the backend live state after apply or rollback', () => {
  assert.match(uiSource, /const liveStates = await API\.getTweakStates\(\)/);
  assert.match(uiSource, /if \(state\.enabled\[id\]\) toast\('Параметр активен'/);
});
