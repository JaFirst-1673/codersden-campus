const { test } = require('node:test');
const assert = require('node:assert/strict');
const { reconcile } = require('./passwordSync');

function fixture() {
  const lock = { token: 'fixture', before: 10000, recoverAt: 120000 };
  const ref = { id: 'student' };
  const profile = { forcePasswordChange: true, passwordResetLock: lock, deviceRevision: 'old' };
  const devices = { active: 'one', devices: [
    { id: 'one', status: 'approved', login: 1 },
    { id: 'two', label: 'Browser', status: 'pending', login: 2 },
  ] };
  const db = { doc: () => devices, runTransaction: fn => fn({
    get: async key => ({ data: () => key === ref ? profile : devices }),
    update: (key, patch) => Object.assign(key === ref ? profile : devices, patch),
  }) };
  return { db, ref, profile, devices, lock };
}
test('recovery uses the Auth password timestamp, keeps the binding and is idempotent', async () => {
  const { db, ref, profile, devices, lock } = fixture();
  await reconcile(db, ref, lock, async () => 11200);
  assert.equal(profile.forcePasswordChange, false);
  assert.equal(profile.passwordChangedAtSeconds, 12);
  assert.notEqual(profile.deviceRevision, 'old');
  assert.equal(devices.active, 'one');
  assert.equal(devices.devices[1].reason, 'invalidated');
  const updated = profile.deviceRevision;
  await reconcile(db, ref, lock, async () => 11200);
  assert.equal(profile.deviceRevision, updated);
});
test('an unchanged password preserves mandatory change and device session', async () => {
  const { db, ref, profile, lock } = fixture();
  await reconcile(db, ref, lock, async () => lock.before);
  assert.equal(profile.forcePasswordChange, true);
  assert.equal(profile.deviceRevision, 'old');
  assert.notEqual(profile.passwordResetLock, lock);
});
test('failed reads and stale workers cannot overwrite newer work', async () => {
  const { db, ref, profile, lock } = fixture();
  await assert.rejects(reconcile(db, ref, lock, async () => { throw Error('offline'); }));
  assert.equal(profile.passwordResetLock, lock);
  profile.passwordResetLock = { token: 'next' };
  await reconcile(db, ref, lock, async () => 13000);
  assert.equal(profile.passwordResetLock.token, 'next');
  assert.equal(profile.forcePasswordChange, true);
});

test('an interrupted manual issue preserves the requirement only when Auth changed the password', async () => {
  for (const applied of [true, false]) {
    const { db, ref, profile, lock } = fixture();
    Object.assign(lock, { temporary: true, previousForce: false });
    await reconcile(db, ref, lock, async () => applied ? 11200 : lock.before);
    assert.equal(profile.forcePasswordChange, applied);
  }
});
