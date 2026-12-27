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

test('only explicitly snapshotted per-user registry tweaks are enabled', () => {
  const readyIds = data.tweaks.filter(t => t.status === 'ready').map(t => t.id).sort();
  assert.deepEqual(readyIds, Object.keys(snapshotSpec).sort());
  for (const [id, entries] of Object.entries(snapshotSpec)) {
    assert.ok(entries.length > 0, `empty snapshot spec: ${id}`);
    for (const entry of entries) {
      assert.match(entry.path, /^HKCU:\\+/);
      assert.ok(entry.name);
      assert.ok(['String', 'DWord'].includes(entry.type));
    }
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
