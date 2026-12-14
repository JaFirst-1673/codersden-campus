const { isDeepStrictEqual } = require('node:util');
const { gunzipSync } = require('node:zlib');
const { checkContestOutput } = require('./contestOutput');

const unsupported = { state: 'unavailable' };
const toCents = value => Math.max(0, Math.round(Number(value || 0) * 100));
const format = work => work.assignmentFormat || work.examFormat || '';

function problemTests(problem) {
  if (problem?.manualGrading) return [];
  const tests = problem?.testCases?.length ? problem.testCases : problem?.codeClass?.tests;
  if (!Array.isArray(tests) || !tests.length || tests.length > 30 ||
      tests.some(test => {
        if (typeof test?.output !== 'string') return true;
        if (typeof test.inputGzip === 'string') {
          return test.inputGzip.length > 300000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(test.inputGzip) ||
            test.output.length > 97500;
        }
        return typeof test.input !== 'string' || test.input.length > 12000 || test.output.length > 12000;
      })) return [];
  return tests;
}

function pointLimits(work) {
  const problems = work.codeProblems || [];
  if (!problems.length) return [];
  const cents = toCents(format(work) === 'code' ? work.totalPoints ?? 10 : work.points_code);
  const requested = problems.map(problem => toCents(problem?.points));
  const specifiedTotal = requested.reduce((sum, points) => sum + points, 0);
  const weights = requested.every(points => points > 0) && specifiedTotal === cents ? requested : problems.map(() => 1);
  const sum = weights.reduce((total, weight) => total + weight, 0);
  let cumulative = 0;
  let distributed = 0;
  return weights.map(weight => {
    cumulative += weight;
    const next = Math.round(cents * cumulative / sum);
    const maximum = next - distributed;
    distributed = next;
    return maximum;
  });
}

function accepts(problem, test, stdout) {
  const actual = stdout.trim().split(/\s+/);
  if (problem.outputChecker === 'bounded-multiple-pair') {
    const input = test.input.trim().split(/\s+/);
    const integer = /^[+-]?\d{1,16}$/;
    if (input.length !== 5 || !input.every(token => integer.test(token))) return false;
    const [a,b,c,d,k] = input.map(BigInt);
    if (k < 1n || a > b || c > d) return false;
    if (actual.length === 1 && actual[0] === '-1') {
      // BigInt division truncates toward zero, so only positive sums need an offset.
      const lower = a + c;
      const firstMultiple = ((lower > 0n ? lower + k - 1n : lower) / k) * k;
      return firstMultiple > b + d;
    }
    if (actual.length !== 2 || !actual.every(token => integer.test(token))) return false;
    const [x,y] = actual.map(BigInt);
    return a <= x && x <= b && c <= y && y <= d && (x + y) % k === 0n;
  }
  if (problem.outputChecker === 'equal-land-cuts') return checkEqualLandCuts(test.input, actual, test.output);
  const contestResult = checkContestOutput(problem.outputChecker, test, stdout);
  if (contestResult !== undefined) return contestResult;
  const expected = test.output.trim().split(/\s+/);
  const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
  return actual.length === expected.length && actual.every((token, index) => {
    const target = expected[index];
    return token === target || (problem.floatTolerance && /[.e]/i.test(token + target) &&
      decimal.test(token) && decimal.test(target) && Math.abs(Number(token) - Number(target)) <= 0.000001);
  });
}

function checkEqualLandCuts(input, tokens, expected) {
  if (expected.trim() === 'NO') return tokens.length === 1 && tokens[0] === 'NO';
  if (tokens.length !== 5 || tokens[0] !== 'YES') return false;
  const [, axis1, at1, axis2, at2] = tokens;
  if (![axis1, axis2].every(axis => axis === 'N' || axis === 'D') ||
      ![at1, at2].every(index => /^\d{1,4}$/.test(index))) return false;
  const rows = input.trim().split('\n');
  const [n, m] = rows[0].trim().split(/\s+/).map(Number);
  const first = Number(at1);
  const second = Number(at2);
  if (first < 1 || first >= (axis1 === 'N' ? n : m) ||
      second < 1 || second >= (axis2 === 'N' ? n : m) ||
      (axis1 === axis2 && first === second)) return false;
  const parts = [[0, 0], [0, 0]];
  for (let i = 0; i < n; i++) {
    const row = rows[i + 1].trim().split(/\s+/);
    for (let j = 0; j < m; j++) {
      const a = (axis1 === 'N' ? i : j) < first ? 0 : 1;
      const b = (axis2 === 'N' ? i : j) < second ? 0 : 1;
      parts[a][b] += Number(row[j]);
    }
  }
  const [[a, b], [c, d]] = parts;
  return ((axis1 !== axis2 || second > first) && a + b === c && c === d) ||
    ((axis1 !== axis2 || second < first) && c + d === a && a === b);
}

function sourceCode(problem, answer) {
  const allowed = ['python', 'cpp'].filter(language => !problem.languages?.length || problem.languages.includes(language));
  for (const language of allowed) {
    const code = answer?.[language];
    if (typeof code === 'string' && code.trim() && code.length <= 50000) return { code, language };
  }
  return null;
}

function createJudge(env = process.env, fetchImpl = fetch) {
  let base;
  try { base = new URL(env.CODECLASS_JUDGE_URL); } catch { return null; }
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || !env.CODECLASS_JUDGE_TOKEN) return null;
  const headers = { 'Content-Type': 'application/json', 'X-Auth-Token': env.CODECLASS_JUDGE_TOKEN };
  async function request(path, options = {}) {
    const response = await fetchImpl(base.href.replace(/\/$/, '') + path, {
      ...options, headers, redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Judge0 request failed');
    return response.json();
  }
  const encode = value => Buffer.from(value).toString('base64');
  return async ({ code, language }, tests, limit) => {
    const languageId = Number(language === 'cpp' ? env.CODECLASS_JUDGE_CPP_ID : env.CODECLASS_JUDGE_PYTHON_ID);
    if (!Number.isSafeInteger(languageId) || languageId <= 0) throw new Error('Missing Judge0 language');
    const submissions = tests.map(test => ({
      source_code: encode(code), language_id: languageId, stdin: encode(test.input),
      cpu_time_limit: limit, wall_time_limit: limit + 3, memory_limit: 256 * 1024,
      enable_network: false, max_file_size: 1024,
    }));
    const queued = await request('/submissions/batch?base64_encoded=true', {
      method: 'POST', body: JSON.stringify({ submissions }),
    });
    if (!Array.isArray(queued) || queued.length !== tests.length ||
        queued.some(item => !/^[\w-]{1,100}$/.test(item?.token || ''))) throw new Error('Judge0 rejected the batch');
    const params = new URLSearchParams({ tokens: queued.map(item => item.token).join(','), base64_encoded: 'true', fields: 'token,status,stdout' });
    for (let attempt = 0; attempt < 24; attempt++) {
      if (attempt) await new Promise(resolve => setTimeout(resolve, 650));
      const polled = (await request('/submissions/batch?' + params)).submissions;
      if (!Array.isArray(polled) || polled.length !== tests.length) throw new Error('Incomplete Judge0 response');
      const byToken = new Map(polled.map(item => [item.token, item]));
      const results = queued.map(item => byToken.get(item.token));
      if (results.every(item => Number(item?.status?.id) >= 3)) {
        return results.map(item => {
          const status = item.status.id;
          if (status >= 13) throw new Error('Judge0 failed to execute');
          return { ok: status === 3, output: Buffer.from(item.stdout || '', 'base64').toString('utf8').slice(0, 100000) };
        });
      }
    }
    throw new Error('Judge0 timed out');
  };
}

async function gradeCode(work, answers, judge) {
  const problems = work.codeProblems || [];
  if (!problems.some(problem => problemTests(problem).length)) return null;
  if (!judge) return unsupported;
  const limits = pointLimits(work);
  const grades = [];
  const deadline = Date.now() + 420000;
  try {
    for (const [index, problem] of problems.entries()) {
      if (work.questionNotices?.[`Code_${index}`]?.excluded) {
        grades.push({ score: 0, feedback: 'Câu đã loại khỏi tính điểm.' });
        continue;
      }
      const storedTests = problemTests(problem);
      if (!storedTests.length) { grades.push(null); continue; }
      if (Date.now() > deadline) return { state: 'error' };
      const answer = answers?.codeAnswers?.[index];
      const source = sourceCode(problem, answer);
      // A stale tab can submit an answer in a language no longer accepted by the paper.
      // Route it to manual review instead of publishing a misleading zero.
      if (!source && problem.languages?.length === 1 &&
          ['cpp', 'python'].some(key => typeof answer?.[key] === 'string' && answer[key].trim())) {
        return { state: 'error' };
      }
      const tests = source && storedTests.some(test => test.inputGzip) ? storedTests.map(test => test.inputGzip ? {
        input: gunzipSync(Buffer.from(test.inputGzip, 'base64'), { maxOutputLength: 8 * 1024 * 1024 }).toString('utf8'),
        output: test.output,
      } : test) : storedTests;
      const time = Number(problem.codeClass?.time || 2);
      const verdicts = source ? await judge(source, tests, Number.isFinite(time) ? Math.max(.1, Math.min(time, 10)) : 2) : [];
      const passed = verdicts.filter((result, testIndex) => result.ok && accepts(problem, tests[testIndex], result.output)).length;
      const score = Math.round(limits[index] * passed / tests.length) / 100;
      grades.push({ score, maxScore: limits[index] / 100, passed, total: tests.length,
        feedback: `${passed}/${tests.length} testcase đạt.` });
    }
  } catch { return { state: 'error' }; }
  return { state: 'graded', grades, allCodeGraded: grades.every(Boolean),
    total: Math.round(100 * grades.reduce((sum, grade) => sum + (grade?.score || 0), 0)) / 100 };
}

function sameSubmission(current, original) {
  return current?.status === original.status && current.attempt === original.attempt &&
    current.submittedAt === original.submittedAt && current.answersSavedAt === original.answersSavedAt &&
    current.completedAt === original.completedAt && isDeepStrictEqual(current.answers, original.answers);
}

module.exports = { createJudge, gradeCode, pointLimits, problemTests, sameSubmission };
