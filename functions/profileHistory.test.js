const { test } = require('node:test');
const assert = require('node:assert/strict');
const { protect, recover } = require('./profileHistory');
process.env.CAMPUS_PROFILE_HISTORY_KEY = require('node:crypto').randomBytes(32).toString('base64');
const fields = [{ key: 'schoolName', from: 'Old School', to: 'New School' }];
test('history stores no full values, verifies current state and binds rollback to student and event', () => {
  const log = { studentId: 'a', ...protect('a', 'id', 'change', fields) };
  assert.ok(!JSON.stringify(log).includes('School'));
  assert.deepEqual(recover(log, 'id', { schoolName: 'New School' }), fields);
  assert.equal(recover(log, 'id', { schoolName: 'Later School' }), null);
  assert.throws(() => recover(log, 'other', {}));
  assert.throws(() => recover({ ...log, studentId: 'b' }, 'id', {}));
  assert.throws(() => recover({ ...log, rollback: 'AAAA' + log.rollback.slice(4) }, 'id', {}));
  assert.notEqual(protect('a', 'id', 'change', fields).rollback, log.rollback);
});
test('first save and restore never persist a recoverable copy', () => {
  for (const kind of ['first', 'restore']) assert.equal(protect('a', 'id', kind, fields).rollback, undefined);
});
