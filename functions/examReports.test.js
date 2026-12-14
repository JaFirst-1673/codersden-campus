const mockDocs = new Map();
const mockRevisions = new Map();
const mockRef = path => ({
  path,
  async get() {
    const value = mockDocs.get(path);
    const revision = mockRevisions.get(path);
    return { exists: value !== undefined, data: () => value, updateTime: { revision, isEqual: other => revision === other.revision } };
  },
});
const mockGetAll = (...refs) => Promise.all(refs.filter(ref => !ref.fieldMask).map(ref => ref.get()));

jest.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({
    doc: mockRef,
    collection: () => ({ select: () => ({ get: async () => ({ docs: [] }) }) }),
    getAll: mockGetAll,
    runTransaction: callback => callback({
      getAll: mockGetAll,
      get: ref => ref.get(),
      set: (ref, value) => mockDocs.set(ref.path, value),
      create: (ref, value) => mockDocs.set(ref.path, value),
      delete: ref => mockDocs.delete(ref.path),
    }),
  }),
}), { virtual: true });
jest.mock('firebase-functions/v2/https', () => ({
  onCall: (options, handler) => handler || options,
  HttpsError: class extends Error { constructor(code, message) { super(message); this.code = code; } },
}), { virtual: true });

jest.mock('firebase-functions/v2/firestore', () => ({ onDocumentWritten: (_, handler) => handler }), { virtual: true });

const { manageExamReport, readExamReport, readParentExamReport } = require('./examReports');
const resultPath = 'examResults/legacyId';
const manage = (action, options = {}, uid = 'teacher') => manageExamReport({
  auth: { uid }, data: { examId: 'exam', resultId: 'legacyId', action, ...options },
});
const read = token => readExamReport({ data: { token } });

beforeEach(() => {
  mockDocs.clear();
  mockRevisions.clear();
  mockDocs.set('users/teacher', { role: 'teacher' });
  mockDocs.set('users/other', { role: 'teacher' });
  mockDocs.set('users/student', { role: 'student', displayName: 'Nguyễn An', email: 'student@example.invalid' });
  mockDocs.set('users/parent', { role: 'parent', studentId: 'student' });
  mockDocs.set('users/otherParent', { role: 'parent', studentId: 'otherStudent' });
  for (const uid of ['teacher', 'other', 'student', 'parent', 'otherParent']) mockDocs.set(`privacyConsents/${uid}/versions/2026-11-24`, {});
  mockDocs.set('classes/class', { teacherId: 'teacher' });
  mockDocs.set('exams/exam', { classId: 'class', title: 'Thi UI', totalPoints: 10, examFormat: 'mc_essay_code_file_link', closesAt: 1, durationMinutes: 1,
    mcQuestions: [{ correctAnswer: 'A', questionText: 'Private prompt' }, { correctAnswer: 'B' }, { correctAnswer: 'C' }],
    essayQuestions: [{}], codeProblems: [{}],
  });
  mockDocs.set(resultPath, {
    examId: 'exam', studentId: 'student', status: 'graded', gradedAt: 'today', score: 8,
    answers: { mcAnswers: ['A', 'A', 'B'], fileLinkAnswer: 'https://example.invalid/private' },
    questionNoticesAtGrading: { MC_2: { excluded: true } },
    itemizedGrades: { mcScore: 2, essayGrades: [{ score: 3 }], codeGrades: [{ score: 0 }], linkGrade: { score: 3 } },
    generalFeedback: '<p>Nhận xét riêng</p>', cameraConsentAt: 123, violations: ['private'],
  });
  mockRevisions.set(resultPath, 1);
});

test('limits publishing to assigned staff and a graded, published attempt', async () => {
  await expect(manageExamReport({ data: {} })).rejects.toHaveProperty('code', 'unauthenticated');
  await expect(manage('create', {}, 'student')).rejects.toHaveProperty('code', 'permission-denied');
  await expect(manage('status', {}, 'other')).rejects.toHaveProperty('code', 'permission-denied');
  await expect(manage('create', { examId: 'does-not-match' })).rejects.toHaveProperty('code', 'not-found');
  mockDocs.get(resultPath).isPublished = false;
  await expect(manage('create')).rejects.toHaveProperty('code', 'failed-precondition');
});

test('serves only the public snapshot to an anonymous visitor, with opt-in identity and feedback', async () => {
  expect(await read('wrong')).toBeNull();
  const { token } = await manage('create');
  expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
  expect(await manage('create')).toEqual({ token });
  expect(await manage('status')).toEqual({ token });
  expect(await read(token)).toEqual({
    title: 'Thi UI', studentName: '', feedback: '', score: 8, total: 10,
    sections: [
      { type: 'MC', score: 2, questions: [
        { number: 1, status: 'correct', score: null },
        { number: 2, status: 'wrong', score: null },
        { number: 3, status: 'excluded', score: null },
      ] },
      { type: 'Essay', score: 3, questions: [{ number: 4, status: 'graded', score: 3 }] },
      { type: 'Code', score: 0, questions: [{ number: 5, status: 'graded', score: 0 }] },
      { type: 'Link', score: 3, questions: [{ number: 6, status: 'graded', score: 3 }] },
    ],
  });
  await manage('revoke');
  expect(await read(token)).toBeNull();
  const next = await manage('create', { showName: true, showFeedback: true });
  expect(next.token).not.toBe(token);
  expect(await read(next.token)).toMatchObject({ studentName: 'Nguyễn An', feedback: 'Nhận xét riêng', feedbackHtml: '<p>Nhận xét riêng</p>' });
});

test('keeps table cells and code readable in the plain-text summary', async () => {
  mockDocs.get(resultPath).generalFeedback =
    '<table><tr><th>Mục</th><th>Điểm</th></tr><tr><td>Tự luận</td><td>5</td></tr></table><pre>print(1)</pre><p>Ôn bài</p>';
  const { token } = await manage('create', { showFeedback: true });
  expect(await read(token)).toMatchObject({ feedback: 'Mục | Điểm\nTự luận | 5\nprint(1)\nÔn bài',
    feedbackHtml: expect.stringContaining('<table>') });
});

test('invalidates the shared report when a result changes or the source exam disappears', async () => {
  const { token } = await manage('create');
  mockDocs.get(resultPath).score = 9;
  mockRevisions.set(resultPath, 2);
  expect(await read(token)).toBeNull();
  expect(await manage('status')).toEqual({ token: null });
  const next = await manage('create');
  expect(next.token).not.toBe(token);
  expect(await read(next.token)).toMatchObject({ score: 9 });
  mockDocs.delete('exams/exam');
  expect(await read(next.token)).toBeNull();
});


test('creates a separate detailed link that requires a linked parent or assigned staff and can be revoked', async () => {
  const exam = mockDocs.get('exams/exam');
  exam.screenMonitorPeerId = 'private';
  exam.mcQuestions[0].explanation = 'Giải thích đáp án A';
  const result = mockDocs.get(resultPath);
  result.answers.essayAnswers = ['Bài tự luận', 'Ignored'];
  result.answers.codeAnswers = [{ python: 'print(1)', private: 'Ignored' }];
  result.itemizedGrades.essayGrades[0].feedback = 'Nhận xét câu tự luận';
  result.answers.fileLinkAnswer = 'javascript:alert(1)';

  expect(await manage('status', { audience: 'parent' })).toEqual({ token: null });
  await expect(manage('create', { audience: 'parent' }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
  const { token: publicToken } = await manage('create');
  const { token, expiresAt } = await manage('create', { audience: 'parent' });
  const readDetail = (token, uid = 'parent') => readParentExamReport({ auth: { uid }, data: { token } });
  await expect(readParentExamReport({ data: { token } })).rejects.toHaveProperty('code', 'unauthenticated');
  await expect(readDetail(token, 'student')).rejects.toHaveProperty('code', 'permission-denied');
  expect(await readDetail(token, 'otherParent')).toBeNull();
  expect(await readDetail(token, 'other')).toBeNull();
  expect(await read(token)).toBeNull();
  expect(await readDetail(publicToken)).toBeNull();
  const report = await readDetail(token);
  expect(report).toMatchObject({
    expiresAt,
    studentName: 'Nguyễn An',
    exam: { mcQuestions: [{ questionText: 'Private prompt', correctAnswer: 'A', explanation: 'Giải thích đáp án A' }, {}, {}] },
    result: {
      generalFeedback: '<p>Nhận xét riêng</p>',
      answers: { essayAnswers: ['Bài tự luận'], codeAnswers: [{ python: 'print(1)' }], fileLinkAnswer: '' },
      itemizedGrades: { essayGrades: [{ score: 3, feedback: 'Nhận xét câu tự luận' }] },
    },
  });
  expect(report.result.answers.codeAnswers).toEqual([{ python: 'print(1)' }]);
  expect(report.exam).not.toHaveProperty('screenMonitorPeerId');
  expect(report.result).not.toHaveProperty('violations');
  await manage('revoke', { audience: 'parent' });
  expect(await readDetail(token)).toBeNull();
  expect(await read(publicToken)).not.toBeNull();
});

test('expires detailed links at 30 days without renewing on access', async () => {
  const duration = 30 * 24 * 60 * 60 * 1000;
  const createdAt = 1000000;
  const clock = jest.spyOn(Date, 'now').mockReturnValue(createdAt);
  try {
    const details = { audience: 'parent' };
    const initial = await manage('create', details);
    expect(initial.expiresAt).toBe(createdAt + duration);
    const get = () => readParentExamReport({ auth: { uid: 'parent' }, data: { token: initial.token } });
    clock.mockReturnValue(initial.expiresAt - 1);
    expect(await get()).not.toBeNull();
    expect(await manage('create', details)).toEqual(initial);
    clock.mockReturnValue(initial.expiresAt);
    expect(await get()).toBeNull();
    expect(await manage('status', details)).toEqual({ token: null });
    const replacement = await manage('create', details);
    expect(replacement.token).not.toBe(initial.token);
    expect(replacement.expiresAt).toBe(initial.expiresAt + duration);
    expect(await get()).toBeNull();
  } finally {
    clock.mockRestore();
  }
});

test('detailed reports keep grades per question and teacher notices sealed until answer release', async () => {
  mockDocs.get('exams/exam').closesAt = Date.now() + 60000;
  mockDocs.get(resultPath).questionNoticesAtGrading = { MC_0: { text: 'Private notice' } };
  const { token } = await manage('create', { audience: 'parent' });
  const view = () => readParentExamReport({ auth: { uid: 'parent' }, data: { token } });
  const held = await view();
  expect(held.exam.answerKeyAvailable).toBe(false);
  expect(held.result.score).toBe(8);
  expect(held.result.questionNoticesAtGrading).toEqual({});
  expect(held.result.itemizedGrades.essayGrades).toEqual([]);
  expect(held.result.itemizedGrades.linkGrade.score).toBeNull();
  expect(held.result.answers.fileLinkAnswer).toBe('');
  mockDocs.get('exams/exam').closesAt = 1;
  const released = await view();
  expect(released.result.questionNoticesAtGrading.MC_0.text).toBe('Private notice');
  expect(released.result.itemizedGrades.essayGrades[0].score).toBe(3);
});

test('public report requires matching exam and a verifiable result version', async () => {
  const { token } = await manage('create');
  mockDocs.get(resultPath).examId = 'different';
  expect(await read(token)).toBeNull();
  mockDocs.get(resultPath).examId = 'exam';
  const key = [...mockDocs.keys()].find(path => path.startsWith('sharedExamReports/'));
  delete mockDocs.get(key).revision;
  expect(await read(token)).toBeNull();
});
