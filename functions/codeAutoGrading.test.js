const assert = require('node:assert/strict');
const { test } = require('node:test');
const { gzipSync } = require('node:zlib');
const { createJudge, gradeCode, pointLimits, sameSubmission } = require('./codeAutoGrading');

test('scores the private suite proportionally, allows valid alternatives, and distributes the full point budget', async () => {
  const input = '1 10 1 7 3';
  const problem = { outputChecker: 'bounded-multiple-pair', testCases: [
    { input, output: '8 7' }, { input, output: '1 2' }, { input, output: '2 4' },
  ], codeClass: { time: 1, tests: [{ input, output: '8 7' }] } };
  const work = { assignmentFormat: 'code', totalPoints: 10, codeProblems: [problem, problem, problem] };
  assert.deepEqual(pointLimits(work), [333, 334, 333]);
  const answers = { codeAnswers: [{ python: 'print(1, 2)' }] };
  const result = await gradeCode(work, answers, async (_, tests, limit) => {
    assert.equal(tests, problem.testCases);
    assert.equal(limit, 1);
    return [{ ok: true, output: '1 2' }, { ok: true, output: '8 7' }, { ok: true, output: '1 1' }];
  });
  assert.equal(result.total, 2.22);
  assert.equal(result.grades[0].passed, 2);
  assert.equal(result.grades[0].total, 3);
  assert.equal(result.grades[1].score, 0);
  assert.deepEqual(await gradeCode(work, answers, null), { state: 'unavailable' });
  assert.deepEqual(await gradeCode(work, answers, async () => { throw Error(); }), { state: 'error' });
});

test('inflates compressed private inputs and accepts valid alternative cuts', async () => {
  const input = '1 3\n9 9 9';
  const work = { assignmentFormat: 'code', codeProblems: [{
    outputChecker: 'equal-land-cuts',
    testCases: [
      { inputGzip: gzipSync(input).toString('base64'), output: 'YES\nD 1\nD 2' },
      { input, output: 'YES\nD 1\nD 2' },
      { input: '1 2\n1 1', output: 'NO' },
    ],
  }] };
  const grades = await gradeCode(work, { codeAnswers: [{ python: 'print(1)' }] }, async (_, tests) => {
    assert.equal(tests[0].input, input);
    assert.equal(tests[0].inputGzip, undefined);
    return [
      { ok: true, output: 'YES\nD 2\nD 1' },
      { ok: true, output: 'YES\nD 1\nD 1' },
      { ok: true, output: 'NO' },
    ];
  });
  assert.equal(grades.grades[0].passed, 2);
  assert.equal(grades.total, 6.67);
});

test('Judge0 adapter sends only code and stdin and resolves responses in submission order', async () => {
  let calls = 0;
  const judge = createJudge({
    CODECLASS_JUDGE_URL: 'https://judge.example', CODECLASS_JUDGE_PYTHON_ID: '71', CODECLASS_JUDGE_TOKEN: 'sample',
  }, async (url, options) => {
    calls++;
    if (options.method === 'POST') {
      const { submissions } = JSON.parse(options.body);
      assert.equal(submissions[0].enable_network, false);
      assert.equal(submissions[0].expected_output, undefined);
      assert.equal(options.headers['X-Auth-Token'], 'sample');
      return { ok: true, json: async () => [{ token: 'a' }, { token: 'b' }] };
    }
    return { ok: true, json: async () => ({ submissions: [
      { token: 'b', status: { id: 5 } },
      { token: 'a', status: { id: 3 }, stdout: 'NDI=' },
    ] }) };
  });
  const result = await judge({ code: 'print(42)', language: 'python' }, [{ input: '' }, { input: '2' }], 1);
  assert.deepEqual(result.map(r => r.ok), [true, false]);
  assert.equal(result[0].output, '42');
  assert.equal(calls, 2);
  assert.equal(createJudge({ CODECLASS_JUDGE_URL: 'http://example', CODECLASS_JUDGE_TOKEN: 'sample' }), null);
});

test('compares attempt and finalized source before overwriting grades', () => {
  const saved = { status: 'submitted', attempt: 1, submittedAt: 'same time', answers: { codeAnswers: [{ cpp: 'code' }] } };
  assert(sameSubmission({ ...saved, answers: structuredClone(saved.answers) }, saved));
  assert(!sameSubmission({ ...saved, attempt: 2 }, saved));
});

test('locked C++ judge ignores phantom main.py and stale Python buffers, including on exams', async () => {
  const problem = { languages: ['cpp'], testCases: [{ input: '2', output: '4' }] };
  const judge = async source => {
    assert.deepEqual(source, { language:'cpp', code:'int main(){}' });
    return [{ok:true, output:'4'}];
  };
  for (const format of ['assignmentFormat','examFormat']) {
    const work = { [format]:'code', totalPoints:10, codeProblems:[problem] };
    const result = await gradeCode(work, {
      codeFiles:[{fileName:'main.py', content:''}], codeAnswers:[{python:'print(0)', cpp:'int main(){}'}]
    }, judge);
    assert.equal(result.total,10);
    assert.equal((await gradeCode(work,{codeAnswers:[{python:'print(4)'}]},judge)).state,'error');
  }
});

test('rejects a no-solution answer for a negative multiple but accepts an impossible interval', async () => {
  const problem = { outputChecker: 'bounded-multiple-pair', testCases: [
    { input: '-2 -2 -1 -1 3', output: '-2 -1' },
    { input: '-2 -2 0 0 3', output: '-1' },
  ] };
  const work = { assignmentFormat: 'code', totalPoints: 10, codeProblems: [problem] };
  const answers = { codeAnswers: [{ python: 'print(-1)' }] };
  const result = await gradeCode(work, answers, async () => problem.testCases.map(() => ({ ok: true, output: '-1' })));
  assert.equal(result.total, 5);
});
