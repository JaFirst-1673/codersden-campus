const assert = require('node:assert/strict');
const { test } = require('node:test');
const { examPaper } = require('./examPaper');
const { withPublicCodeClass } = require('./codeClassPaper');

test('learner papers include explicit sample tests and exclude private tests and solutions', () => {
  const question = {
    description: 'Cộng hai số',
    codeClass: { time: 2, tests: [{ input: '2 3', output: '5', explanation: '2 + 3 bằng 5.', hidden: 'private marker' }], solution: 'reference code' },
    testCases: [{ input: 'zero', output: 'private expected' }],
  };
  const projected = { description: 'Cộng hai số', codeClass: { time: 2, tests: [{ input: '2 3', output: '5', explanation: '2 + 3 bằng 5.' }] } };
  assert.deepEqual(examPaper({ codeProblems: [question] }, false).codeProblems, [projected]);
  assert.deepEqual(examPaper({ codeProblems: [question] }, true).codeProblems, [projected]);
  assert.deepEqual(withPublicCodeClass(question, { description: question.description }), projected);
  assert.deepEqual(examPaper({ codeProblems: [{ testCases: question.testCases }] }, false).codeProblems, [{}]);
});

test('publishes structured content for the IDE and releases solutions only in answer review', () => {
  const question = {
    contestProblem: true, slug: 'tong-hai-so-example', inputDescription: 'Hai số nguyên',
    outputDescription: 'Một số nguyên', constraints: '1 ≤ a ≤ 100', languages: ['cpp'],
    statementSections: { requirements: '<p>Tính tổng.</p>', input: '<p>Hai số.</p>', testCases: 'private' },
    originalStatement: '<p>Đề gốc.</p>',
    starterCodes: { cpp: '// Bắt đầu từ đây', privateReference: 'solution code' },
    explanation: 'Lời giải của giáo viên', manualGrading: true, challengeEligible: true,
    testCases: [{ input: 'internal', output: 'internal' }],
  };
  const work = { codeProblems: [question] };
  const [duringExam] = examPaper(work, false).codeProblems;
  assert.equal(duringExam.slug, question.slug);
  assert.equal(duringExam.inputDescription, question.inputDescription);
  assert.deepEqual(duringExam.statementSections, { requirements: '<p>Tính tổng.</p>', input: '<p>Hai số.</p>' });
  assert.equal(duringExam.originalStatement, question.originalStatement);
  assert.deepEqual(duringExam.starterCodes, { cpp: '// Bắt đầu từ đây' });
  assert.equal(duringExam.explanation, undefined);
  assert.equal(duringExam.testCases, undefined);
  assert.equal(duringExam.challengeEligible, undefined);
  assert.equal(examPaper(work, true).codeProblems[0].explanation, question.explanation);
});
