const test = require('node:test');
const assert = require('node:assert/strict');
const { candidates, matches } = require('./pcapLegacy');
const row = { slot: 1, score: 95, timestamp: 124, passed: true };
test('one best eligible legacy score per slot, no active or credited slots', () => {
  const old = [
    row,
    { ...row, score: 85 },
    { ...row, slot: 2 },
    { ...row, slot: 3 },
    { ...row, slot: 4, score: 69 },
    { ...row, slot: 5, passed: false },
    { ...row, slot: 11 },
  ];
  const p = {
    legacyMinitests: { 1: old },
    verifiedModules: { 1: { minitests: { 2: { status: 'passed' }, 3: { activeId: 'active' } } } },
  };
  assert.deepEqual([...candidates(p, 1).values()], [row]);
});
test('automatic credit requires matching original submission, recomputed score and module', () => {
  const questions = Array.from({ length: 20 }, (_, i) => ({ key: String(i), optionA: 'A', correctAnswer: 'A' }));
  const answers = Object.fromEntries(questions.slice(1).map((q) => [q.key, 'A']));
  const s = {
    status: 'submitted',
    submittedAt: 124,
    module: 1,
    slot: 1,
    score: 95,
    passed: true,
    questions,
    answers,
  };
  assert.ok(matches(s, 1, row));
  for (const change of [
    { answers: {} },
    { submittedAt: 125 },
    { slot: 2 },
    { module: 2 },
    { status: 'active' },
    { questions: [] },
    { score: 70 },
  ])
    assert.ok(!matches({ ...s, ...change }, 1, row));
});
