const { test } = require('node:test');
const assert = require('node:assert/strict');
const { accrue, lastStudy } = require('./pcapStudy');
const now = Date.parse('2026-12-01T17:00:10Z');
test('study pulses split at VN midnight and only count non-overlapping intervals', () => {
  const first = accrue(undefined, now, 'theory', 30000, 'token-001');
  assert.deepEqual(first.days, [
    { date: '2026-12-01', theory: 20000 },
    { date: '2026-12-02', theory: 10000 },
  ]);
  assert.equal(accrue(first, now + 15000, 'theory', 30000, 'token-001'), null);
  const next = accrue(first, now + 15000, 'practice', 30000, 'token-002');
  assert.equal(next.total, 45000);
  assert.equal(next.days[1].practice, 15000);
  assert.throws(() => accrue(next, now + 40000, 'practice', 60000, 'token-003'));
  assert.throws(() => accrue(next, now + 40000, 'idle', 10000, 'token-004'));
});
test('latest verified assessment contributes activity even with missing or future activity logs', () => {
  const p = {
    activity: { dates: ['2026-12-03', '2026-02-30'] },
    modules: { 1: { minitests: { 1: { attempts: [{ timestamp: now - 11000 }] } } } },
  };
  assert.equal(lastStudy(p, now).days, 1);
  p.mockExam = { attempts: [{ timestamp: now }] };
  assert.equal(lastStudy(p, now).days, 0);
});
