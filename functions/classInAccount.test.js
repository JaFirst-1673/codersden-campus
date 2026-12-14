const assert = require('node:assert/strict');
const { test } = require('node:test');
const { manageClassInAccount } = require('./classInAccount');

const details = { name: 'Demo', countryCode: '+84', phone: '0123456789', password: 'Synthetic Pass 01' };

function classroomFixture(overrides = {}) {
  const data = new Map([
    ['classes/c', { type: 'pathway', teacherId: 'primary', teacherIds: ['alternate'], ...overrides }],
  ]);
  const db = {
    collection: collection => ({ doc: docId => `${collection}/${docId}` }),
    runTransaction: async callback => callback({
      get: async ref => ({ data: () => data.get(ref) }),
      set: (ref, value) => data.set(ref, value),
      update: (ref, patch) => data.set(ref, { ...data.get(ref), ...patch }),
    }),
  };
  const call = (uid, role, action, fields) =>
    manageClassInAccount({ db, uid, user: { role } }, { classId: 'c', action, ...fields });
  return { call, data };
}

test('admin configures ClassIn and assigned teachers read it', async () => {
  const { call, data } = classroomFixture({ type: '', batchType: 'Pathway' });
  assert.deepEqual(await call('primary', 'teacher', 'read'), { account: null });
  assert.deepEqual(await call('admin', 'admin', 'save', details), { saved: true });
  assert.equal(data.get('classes/c').classInConfigured, true);
  assert.equal('password' in data.get('classes/c'), false);
  assert.deepEqual(await call('primary', 'teacher', 'read'), { account: details });
  assert.deepEqual(await call('alternate', 'teacher', 'read'), { account: details });
  assert.deepEqual(await call('admin', 'admin', 'read'), { account: details });
  await assert.rejects(call('primary', 'teacher', 'save', details), { code: 'permission-denied' });
  await assert.rejects(call('outsider', 'teacher', 'read'), { code: 'permission-denied' });
  for (const role of ['student', 'parent', 'coordinator']) {
    await assert.rejects(call('primary', role, 'read'), { code: 'permission-denied' });
  }
});

test('credentials are blocked for other class types and invalid settings are rejected', async () => {
  const { call, data } = classroomFixture();
  await assert.rejects(call('admin', 'admin', 'save', { ...details, phone: 'abc' }), { code: 'invalid-argument' });
  await call('admin', 'admin', 'save', details);
  data.get('classes/c').type = 'group';
  await assert.rejects(call('primary', 'teacher', 'read'), { code: 'failed-precondition' });
  await assert.rejects(call('admin', 'admin', 'save', details), { code: 'failed-precondition' });
});
