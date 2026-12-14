const assert = require('node:assert/strict');
const { test } = require('node:test');
const { sandboxJudge } = require('./codeSandbox');
const { gradeCode } = require('./codeAutoGrading');

test('scores private Python tests and continues after a timed-out execution', async () => {
  const work = { assignmentFormat: 'code', totalPoints: 10, codeProblems: [{
    codeClass: { time: .2, tests: [{ input: '3', output: '6' }] },
    testCases: [{ input: '1', output: '2' }, { input: '0', output: '0' }, { input: '2', output: '4' }],
  }] };
  const python = 'n = int(input())\nwhile n == 0:\n    pass\nprint(n * 2)';
  const result = await gradeCode(work, { codeAnswers: [{ python }] }, sandboxJudge);
  assert.equal(result.state, 'graded');
  assert.equal(result.total, 6.67);
  assert.equal(result.grades[0].passed, 2);
  assert.equal(result.grades[0].total, 3);
});

test('executes compiled C++ with fresh stdin for each testcase', async () => {
  const code = '#include <bits/stdc++.h>\nint main(){int n; std::cin >> n; std::cout << n * 2;}';
  const result = await sandboxJudge({ language: 'cpp', code }, [{ input: '2' }, { input: '6' }], 1);
  assert.deepEqual(result, [{ ok: true, output: '4' }, { ok: true, output: '12' }]);
  assert.deepEqual(await sandboxJudge({ language: 'cpp', code: 'int main( {' }, [{ input: '' }], 1),
    [{ ok: false, output: '' }]);
});
