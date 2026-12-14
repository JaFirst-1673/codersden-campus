const test = require('node:test');
const assert = require('node:assert/strict');
const { autoConfirmed } = require('./reportConfirmation');
test('confirmation cutoff in Vietnam applies only to published reports', () => {
  const report = { isPublished: true, lastUpdated: { toMillis: () => Date.parse('2026-12-09T16:59:59.999Z') } };
  assert.equal(autoConfirmed(report), true);
  assert.equal(autoConfirmed({ ...report, isPublished: false }), false);
  assert.equal(autoConfirmed({ ...report, publishedAt: new Date('2026-12-09T17:00:00Z') }), false);
  assert.equal(autoConfirmed({ isPublished: true }), false);
});
test('class 0011 exempts HP4–7 even when republished, without affecting HP8 or other classes', () => {
  const report = { isPublished: true, lastUpdated: new Date('2026-12-12T10:00:00Z') };
  const lesson = { classId: 's9yBMcaLYbpsLyA10Fl9', hocPhan: 5 };
  for (const hocPhan of [4, '5', 6, 7]) assert.equal(autoConfirmed(report, { ...lesson, hocPhan }), true);
  assert.equal(autoConfirmed(report, { ...lesson, hocPhan: 8 }), false);
  assert.equal(autoConfirmed(report, { ...lesson, classId: 'other' }), false);
  assert.equal(autoConfirmed({ ...report, isPublished: false }, lesson), false);
});
