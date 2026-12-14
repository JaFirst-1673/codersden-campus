const mockDocs = new Map();
const mockRef = path => ({
  path,
  get: async () => ({ exists: mockDocs.has(path), data: () => mockDocs.get(path) }),
});
const mockDb = {
  doc: mockRef,
  collection: path => ({ select: () => ({ get: async () => ({ docs: [] }) }), where: () => ({ get: async () => ({ docs: [] }), path }) }),
  runTransaction: async callback => callback({
    get: ref => ref.get(),
    update: (ref, fields) => mockDocs.set(ref.path, { ...mockDocs.get(ref.path), ...fields }),
    set: (ref, fields) => mockDocs.set(ref.path, { ...mockDocs.get(ref.path), ...fields }),
  }),
};
jest.mock('firebase-admin/firestore', () => ({ getFirestore: () => mockDb }), { virtual: true });
jest.mock('firebase-functions/v2/https', () => ({
  onCall: (options, handler) => handler || options,
  HttpsError: class extends Error { constructor(code, message) { super(message); this.code = code; } },
}), { virtual: true });
jest.mock('firebase-functions/v2/firestore', () => ({ onDocumentWritten: (_, handler) => handler }), { virtual: true });

jest.mock('./educationMailRichText', () => ({}));

const { readExamPaper } = require('./examAccess');
const { submission } = require('./proctoring/submission');
const { buildReport } = require('./examReports');
const call = mode => readExamPaper({ auth: { token: { campusLogin: 1, campusSession: "test" }, uid: 'student' }, data: { examId: 'exam', mode } });
const examId = 'exams/exam';
const resultId = 'examResults/exam_student';

beforeEach(() => {
  mockDocs.clear();
  const photoURL = 'https://example.test/approved.jpg';
  mockDocs.set('users/student', { role: 'student', deviceLogin: 1, deviceRevision: 'test', studentProfileComplete: true, studentProfileVersion: 2, photoURL, studentPhoto: { status: 'approved', url: photoURL } });
  mockDocs.set('privacyConsents/student/versions/2026-11-24', {});
  mockDocs.set('classes/class', { studentIds: ['student', 'peer'] });
  mockDocs.set(examId, {
    classId: 'class', title: 'Bài thi thử', examFormat: 'hkico',
    opensAt: Date.now() - 1000, closesAt: Date.now() + 60000, durationMinutes: 1,
    paperMode: 'multiple', paperDistribution: 'balanced', paperAssignments: { student: 'M02', peer: 'M01' },
    hkico_correctPoint: 2, hkico_wrongPoint: -1, hkico_basePoint: 4,
    paperVariants: [
      { code: 'M01', mcQuestions: [{ questionText: 'Paper one', correctAnswer: 'A' }] },
      { code: 'M02', mcQuestions: [{ questionText: 'Paper two', correctAnswer: 'B' }, { questionText: 'Second', correctAnswer: 'C' }] },
    ],
  });
});

test('delivers only the assigned paper, saves its code and scores and reviews that paper', async () => {
  expect(await call('take')).toMatchObject({ preflight: true });
  expect(await call('take')).not.toHaveProperty('mcQuestions');
  const { paper } = await call('start');
  expect(paper.paperCode).toBe('M02');
  expect(paper.mcQuestions).toEqual([{ questionText: 'Paper two' }, { questionText: 'Second' }]);
  expect(paper).not.toHaveProperty('paperAssignments');
  expect(mockDocs.get(resultId).paperCode).toBe('M02');
  await submission({ db: mockDb, root: { collection: () => ({ doc: () => mockRef('pending') }) }, examId: 'exam',
    uid: 'student', classroom: mockDocs.get('classes/class'), student: true, now: Date.now(),
    data: { action: 'requestSubmission', answers: { mcAnswers: ['B', 'C'] } } });
  const result = mockDocs.get(resultId);
  expect(result).toMatchObject({ status: 'completed', score: 8, paperCode: 'M02', answers: { mcAnswers: ['B', 'C'] } });
  await expect(call('review')).rejects.toMatchObject({ code: 'failed-precondition' });
  mockDocs.set(resultId, { ...result, status: 'graded', isPublished: true });
  expect(await call('review')).toMatchObject({ answerKeyAvailable: false });
  expect(await call('review')).not.toHaveProperty('mcQuestions');
  mockDocs.get(examId).closesAt = Date.now() - 80000;
  expect((await call('review')).mcQuestions[0].correctAnswer).toBe('B');
  expect(buildReport(mockDocs.get(examId), result, null, {}).sections[0].questions.map(q => q.status)).toEqual(['correct', 'correct']);
});

test('reserves the least used code for a late student and keeps it on start', async () => {
  mockDocs.get(examId).paperAssignments = { peer: 'M01' };
  expect((await call('take')).paperCode).toBeUndefined();
  expect((await call('start')).paper.paperCode).toBe('M02');
  expect(mockDocs.get(examId).paperAssignments.student).toBe('M02');
  await call('start');
  expect(mockDocs.get(resultId).paperCode).toBe('M02');
});

test('keeps shared legacy exams on their original question list', async () => {
  mockDocs.set(examId, { ...mockDocs.get(examId), paperMode: undefined, mcQuestions: [{ questionText: 'Shared', correctAnswer: 'A' }] });
  expect((await call('start')).paper.mcQuestions).toEqual([{ questionText: 'Shared' }]);
  expect(mockDocs.get(resultId)).not.toHaveProperty('paperCode');
});

test('parent gradebook distinguishes a pending attempt without exposing unpublished marks', async () => {
  const q = {where:jest.fn().mockReturnThis(),select:jest.fn().mockReturnThis(),get:async()=>({docs:[
    {id:'1',data:()=>({examId:'a',status:'graded',score:0,isPublished:true})},
    {id:'2',data:()=>({examId:'b',status:'graded',score:8,isPublished:false})},
    {id:'3',data:()=>({examId:'c',status:'completed',score:4})}
  ]})};
  const {listParentExamResults} = require('./examAccess');
  mockDocs.set('users/parent',{role:'parent',studentId:'child'});
  mockDocs.set('privacyConsents/parent/versions/2026-11-24',{acceptedAt:Date.now()});
  const auth = {uid:'parent'};
  const spy = jest.spyOn(mockDb,'collection').mockReturnValue(q);
  try {
  const result = await listParentExamResults({auth,data:{gradebook:true}});
  expect(q.where).toHaveBeenCalledWith('studentId','==','child');
  expect(result.pending).toEqual(['b','c']);
  expect(result.published).toEqual([expect.objectContaining({examId:'a',score:0})]);
  expect(await listParentExamResults({auth,data:{}})).toEqual(result.published);
  } finally { spy.mockRestore(); }
});
