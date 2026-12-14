const test = require('node:test');
const assert = require('node:assert/strict');
const { campusPasswordLink } = require('./campusPasswordLink');
const base = 'https://example.invalid/__/auth/action?';
test('preserves only the reset code in the Campus fragment', () => {
  const url = campusPasswordLink(base + 'apiKey=sample&mode=resetPassword&oobCode=x%2By%3D&continueUrl=https://example.invalid');
  assert.equal(url, 'https://codersden.tech/dat-mat-khau#oobCode=x%2By%3D');
});
test('rejects missing, ambiguous or unrelated actions', () => {
  for (const query of ['mode=resetPassword','mode=verifyEmail&oobCode=test','mode=resetPassword&oobCode=a&oobCode=b']) {
    assert.throws(() => campusPasswordLink(base + query));
  }
});
