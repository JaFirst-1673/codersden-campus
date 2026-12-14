const mockDocs = new Map();
const mockRef = path => ({ get: async () => ({ exists: mockDocs.has(path), data: () => mockDocs.get(path) }) });
const mockBytes = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0xff, 0xd9]);
const mockDownload = jest.fn(async () => [mockBytes]);
const mockFile = jest.fn(() => ({
  getMetadata: async () => [{ contentType: 'image/jpeg', size: mockBytes.length }],
  download: mockDownload,
}));

jest.mock('firebase-admin/firestore', () => ({
  getFirestore: () => ({
    doc: mockRef,
    collection: collection => ({ where:()=>({select:()=>({get:async()=>({docs:[]})})}), doc: id => mockRef(`${collection}/${id}`) }),
    getAll: (...refs) => Promise.all(refs.filter(ref => !ref.fieldMask).map(ref => ref.get())),
  }),
}), { virtual: true });
jest.mock('firebase-admin/storage', () => ({ getStorage: () => ({ bucket: () => ({ file: mockFile }) }) }), { virtual: true });
jest.mock('firebase-functions/v2/https', () => ({
  onCall: (options, handler) => handler || options,
  HttpsError: class extends Error {
    constructor(code, message) { super(message); this.code = code; }
  },
}), { virtual: true });

const { readSharedReport } = require('./publicAccess');
const { readReportStudentPortrait } = require('./studentAvatar');
const { PRIVACY_VERSION } = require('./access');
const share = { studentId: 'student', classId: 'class', lessonId: 'lesson', type: 'student_report',
  classInfo: { className: 'Lớp A' }, studentInfo: { name: 'Nguyễn An' } };
const publishedPath = 'profile-avatars/student/01234567-0123-0123-0123-0123456789ab.jpg';
const privateUrl = 'https://example.invalid/avatar-token';
const read = (code = 'report-code') => readSharedReport({ data: { code } });

beforeEach(() => {
  jest.clearAllMocks();
  mockDocs.clear();
  mockDocs.set('student_public_reports/report-code', share);
  mockDocs.set('classes/class', { studentIds: ['student'] });
  mockDocs.set('lessons/lesson', { classId: 'class', periodicStudentReports: { student: { isPublished: true } } });
  mockDocs.set('users/student', { photoURL: privateUrl, studentPhoto: { status: 'approved', url: privateUrl } });
  mockDocs.set('studentAvatarReviews/student', { status: 'approved', publishedPath });
});

test('shared reports omit even approved profile images and do not read Storage', async () => {
  const report = await read();
  expect(report.studentInfo).toEqual({ name: 'Nguyễn An' });
  expect(mockFile).not.toHaveBeenCalled();
  expect(JSON.stringify(report)).not.toContain(privateUrl);
});

test('a published lesson share omits the student photo and respects withdrawal', async () => {
  mockDocs.set('student_public_reports/report-code', { ...share, lessonId: 'lesson' });
  mockDocs.set('lessons/lesson', { classId: 'class', periodicStudentReports: { student: { isPublished: true } } });
  expect((await read()).studentInfo).not.toHaveProperty('photoURL');
  mockFile.mockClear();
  mockDocs.set('lessons/lesson', { classId: 'class', periodicStudentReports: { student: { isPublished: false } } });
  expect(await read()).toBeNull();
  expect(mockFile).not.toHaveBeenCalled();
});

test('suppresses the portrait for rejected photos, unrelated students and missing share codes', async () => {
  mockDocs.set('studentAvatarReviews/student', { status: 'rejected', publishedPath });
  expect((await read()).studentInfo).toEqual({ name: 'Nguyễn An' });
  mockDocs.set('studentAvatarReviews/student', { status: 'approved', publishedPath });
  mockDocs.set('classes/class', { studentIds: ['other-student'] });
  expect(await read()).toBeNull();
  expect(await read('missing')).toBeNull();
  expect(mockFile).not.toHaveBeenCalled();
});

test('refuses shares without a verified lesson, with mismatched classes, or with sharing turned off', async () => {
  for (const record of [{ ...share, lessonId: null }, { ...share, classId: 'other-class' }, { ...share, published: false }]) {
    mockDocs.set('student_public_reports/report-code', record);
    expect(await read()).toBeNull();
  }
  expect(mockFile).not.toHaveBeenCalled();
});

test('PDF export returns inline JPEG bytes to the assigned staff and the learner or linked parent', async () => {
  mockDocs.set('classes/class', { studentIds: ['student'], teacherIds: ['teacher'] });
  mockDocs.set('lessons/lesson', { classId: 'class', periodicStudentReports: { student: { isPublished: true } } });
  mockDocs.set('users/teacher', { role: 'teacher' });
  mockDocs.set('users/unassigned', { role: 'teacher' });
  mockDocs.set('users/parent', { role: 'parent', studentId: 'student' });
  mockDocs.set('users/otherParent', { role: 'parent', studentId: 'other-student' });
  mockDocs.set('users/student', { ...mockDocs.get('users/student'), role: 'student', deviceLogin: 1, deviceRevision: 'test', studentProfileComplete: true, studentProfileVersion: 2 });
  for (const uid of ['teacher', 'unassigned', 'student', 'parent', 'otherParent']) {
    mockDocs.set(`privacyConsents/${uid}/versions/${PRIVACY_VERSION}`, {});
  }
  const readPortrait = uid => readReportStudentPortrait({ auth: { token: { campusLogin: 1, campusSession: "test" }, uid }, data: { lessonId: 'lesson', studentId: 'student' } });
  const portrait = `data:image/jpeg;base64,${mockBytes.toString('base64')}`;

  await expect(readReportStudentPortrait({ data: { lessonId: 'lesson', studentId: 'student' } })).rejects.toHaveProperty('code', 'unauthenticated');
  await expect(readPortrait('unassigned')).rejects.toHaveProperty('code', 'permission-denied');
  await expect(readPortrait('otherParent')).rejects.toHaveProperty('code', 'permission-denied');
  expect(mockDownload).not.toHaveBeenCalled();
  for (const uid of ['teacher', 'student', 'parent']) await expect(readPortrait(uid)).resolves.toEqual({ portrait });

  mockDocs.set('lessons/lesson', { classId: 'class' });
  await expect(readPortrait('parent')).rejects.toHaveProperty('code', 'permission-denied');
  await expect(readPortrait('teacher')).resolves.toEqual({ portrait });
  mockDocs.set('studentAvatarReviews/student', { status: 'approved', publishedPath: publishedPath.replace('/student/', '/other-student/') });
  await expect(readPortrait('teacher')).rejects.toHaveProperty('code', 'failed-precondition');
  mockDocs.set('users/student', { role: 'student', studentPhoto: { status: 'rejected' } });
  await expect(readPortrait('teacher')).resolves.toEqual({ portrait: null });
});

test('public CV omits draft text and the contents of hidden sections', async () => {
  const { readPublicPortfolio } = require('./publicAccess');
  const customId = '37da1290-47b7-42c6-afa3-7fc9421c8aea';
  mockDocs.set('student_portfolios/student', {
    displayName: 'An', published: true, bio: 'Giới thiệu trước đây',
    cvDraft: { bio: 'Bản nháp riêng tư' }, gpaByHP: { 2: 9 },
    cv: { bio: 'Đã công khai', sections: [
      { id: customId, title: 'Hoạt động', body: 'Câu lạc bộ lập trình' },
      { id: 'results', hidden: true },
      { id: '37da1290-47b7-42c6-afa3-7fc9421c8aeb', title: 'Ẩn', body: 'Nội dung ẩn', hidden: true },
    ] },
  });
  const response = await readPublicPortfolio({ data: { studentId: 'student' } });
  expect(response.cv).toEqual({ bio: 'Đã công khai', sections: [
    { id: customId, title: 'Hoạt động', body: 'Câu lạc bộ lập trình' },
    { id: 'results', hidden: true },
  ] });
  expect(response).not.toHaveProperty('cvDraft');
  expect(response).not.toHaveProperty('gpaByHP');
  expect(response).not.toHaveProperty('bio');
  mockDocs.set('student_portfolios/student', { published: false, cvDraft: { bio: 'Chưa đăng' } });
  await expect(readPublicPortfolio({ data: { studentId: 'student' } })).resolves.toBeNull();
});

test('portfolio publication requires an explicit flag or a previous publication timestamp', async () => {
  const { readPublicPortfolio } = require('./publicAccess');
  const readPortfolio = () => readPublicPortfolio({ data: { studentId: 'student' } });
  const draft = { displayName: 'An', bio: 'Nội dung hồ sơ' };
  const publishedAt = '2026-12-01T09:00:00.000Z';
  for (const record of [draft, { ...draft, publishedAt: 'unknown' }, { ...draft, published: false, publishedAt }]) {
    mockDocs.set('student_portfolios/student', record);
    await expect(readPortfolio()).resolves.toBeNull();
  }
  mockDocs.set('student_portfolios/student', { ...draft, publishedAt });
  await expect(readPortfolio()).resolves.toMatchObject({ displayName: 'An', publishedAt });
});

test('report lookup requests only one student’s publication metadata and the necessary class fields', async () => {
  const { reportLesson, reportClass } = require('./reportPrivacy');
  const db = { doc: mockRef, getAll: jest.fn(async ref => [await ref.get()]) };
  await reportLesson(db, 'lesson', 'student');
  await reportClass(db, 'class');
  await reportClass(db, 'class', true);
  expect(db.getAll.mock.calls.map(([, options]) => options.fieldMask)).toEqual([
    ['classId', 'hocPhan', 'periodicStudentReports.student.isPublished',
      'periodicStudentReports.student.publicationVersion', 'periodicStudentReports.student.lastUpdated'],
    ['studentIds'],
    ['studentIds', 'teacherId', 'teacherIds'],
  ]);
});

test('public reports require a roster and never return private profile fields', async () => {
  mockDocs.set('student_public_reports/report-code', {
    ...share, studentInfo: { name: 'An', phone: 'private', personalEmail: 'private@example.test' },
  });
  expect(Object.keys((await read()).studentInfo).sort()).toEqual(['name']);
  mockDocs.set('classes/class', { studentIds: 'student' });
  mockDownload.mockClear();
  expect(await read()).toBeNull();
  expect(mockDownload).not.toHaveBeenCalled();
});

test('report exposes only released rubric comments and the current student allocation', async () => {
  mockDocs.set('student_public_reports/report-code', { ...share, capstoneData: {project:{key:'p'},submission:{key:'s'}} });
  mockDocs.set('capstone_projects/p', {classId:'class',type:'GROUP'});
  mockDocs.set('capstone_submissions/s', {projectId:'p',memberIds:['student'],isPublished:true,
    rubricFeedback:{'0_0':'Đúng yêu cầu',internal:'Private'},teacherScoreTotal:8,
    memberAllocations:[{studentId:'student',score:0},{studentId:'other',score:10}]});
  const project = (await read()).capstoneData;
  expect(project.submission.rubricFeedback).toEqual({'0_0':'Đúng yêu cầu'});
  expect(project.personalScore).toBe(0);
  expect(project.submission.memberAllocations).toBeUndefined();
});

test('checks export and email versions, including dated legacy mail links', async () => {
  const current = { isPublished: true, publicationVersion: 'v2', lastUpdated: { toMillis: () => 1000 } };
  mockDocs.set('lessons/lesson', { classId: 'class', periodicStudentReports: { student: current } });
  const shared = fields => {
    mockDocs.set('student_public_reports/report-code', { ...share, ...fields });
    return read();
  };
  expect(await shared({ periodicReport: { publicationVersion: 'v1' } })).toBeNull();
  expect(await shared({ publicationVersion: 'v1' })).toBeNull();
  expect(await shared({ createdAt: new Date(900).toISOString() })).toBeNull();
  expect(await shared({})).toBeNull();
  expect(await shared({ createdAt: new Date(1100).toISOString() })).toBeTruthy();
  expect(await shared({ periodicReport: { publicationVersion: 'v2' } })).toBeTruthy();
  expect(await shared({ publicationVersion: 'v2' })).toBeTruthy();
});
