const mockDocs = new Map();
const mockRef = path => ({
  path,
  id: path.split('/').pop(),
  get: async () => ({ exists: mockDocs.has(path), data: () => mockDocs.get(path) }),
});
const mockCollection = (name, filters = []) => ({
  doc: key => mockRef(`${name}/${key}`),
  where: (field, operator, value) => mockCollection(name, [...filters, [field, value]]),
  get: async () => ({ docs: [...mockDocs].filter(([path, data]) => path.startsWith(name + '/') &&
    filters.every(([field, value]) => data[field] === value)).map(([path, data]) => ({
    id: mockRef(path).id, ref: mockRef(path), data: () => data,
  })) }),
});

jest.mock('firebase-admin/firestore', () => ({ getFirestore: () => ({
  doc: mockRef,
  collection: mockCollection,
  runTransaction: callback => callback({
    get: target => target.get(),
    update: (ref, value) => mockDocs.set(ref.path, { ...mockDocs.get(ref.path), ...value }),
    create: (ref, value) => mockDocs.set(ref.path, value),
  }),
}) }), { virtual: true });
jest.mock('firebase-functions/v2/https', () => ({
  onCall: handler => handler,
  HttpsError: class extends Error { constructor(code, message) { super(message); this.code = code; } },
}), { virtual: true });

const { weeklyProgress } = require('./weeklyProgress');
const form = { teamName: 'Nhóm A', members: [{ name: 'An' }], checklist: [{ item: 'Xong thiết kế' }] };
const request = (uid, action, extra = {}) => weeklyProgress({ auth: { token: { campusLogin: 1, campusSession: "test" }, uid }, data: { action, projectId: 'project', ...extra } });
const save = (uid, weekNumber, version, values = form) => request(uid, 'save', { weekNumber, version, values });

beforeEach(() => {
  mockDocs.clear();
  for (const uid of ['leader', 'member', 'other', 'unassigned', 'outside']) {
    const photoURL = `https://example.test/${uid}.jpg`;
    mockDocs.set(`users/${uid}`, { role: 'student', deviceLogin: 1, deviceRevision: 'test', studentProfileComplete: true, studentProfileVersion: 2, photoURL, studentPhoto: { status: 'approved', url: photoURL } });
    mockDocs.set(`privacyConsents/${uid}/versions/2026-11-24`, {});
  }
  mockDocs.set('classes/class', { studentIds: ['leader', 'member', 'other', 'unassigned'] });
  mockDocs.set('capstone_projects/project', { classId: 'class', hocPhan: 4, type: 'GROUP',
    requiresWeeklyProgress: true, weeklyProgressCount: 4,
    groups: [{ leaderId: 'leader', memberIds: ['leader', 'member'] }, { leaderId: 'other', memberIds: ['other'] }],
  });
});

test('any current member can create and update the group report while other groups are isolated', async () => {
  await expect(request('outside', 'list')).rejects.toHaveProperty('code', 'permission-denied');
  await expect(request('unassigned', 'list')).rejects.toHaveProperty('code', 'permission-denied');
  const { report } = await save('member', 1, null);
  expect(report).toMatchObject({ ownerId: 'leader', submittedBy: 'member', studentRevision: 1 });
  expect((await request('leader', 'list')).reports).toEqual([report]);
  expect((await request('other', 'list')).reports).toEqual([]);
  await expect(save('leader', 1, null)).rejects.toHaveProperty('code', 'aborted');
  const revised = (await save('leader', 1, 1)).report;
  expect(revised).toMatchObject({ key: report.key, ownerId: 'leader', submittedBy: 'leader', studentRevision: 2 });
  await expect(save('member', 1, 1)).rejects.toHaveProperty('code', 'aborted');
});

test('members can edit a legacy report without changing teacher feedback and week 4 follows week 3', async () => {
  await expect(save('member', 4, null)).rejects.toHaveProperty('code', 'failed-precondition');
  mockDocs.set('weekly_progress_reports/legacy', {
    projectId: 'project', classId: 'class', ownerId: 'leader', weekNumber: 3,
    teacherFeedback: 'Nhận xét cũ', submittedAt: '2026-11-24T12:00:00Z',
  });
  const { report } = await save('member', 3, 0, { ...form, teacherFeedback: 'Giả mạo', ownerId: 'other' });
  expect(report).toMatchObject({ key: 'legacy', teacherFeedback: 'Nhận xét cũ', ownerId: 'leader', studentRevision: 1 });
  expect((await save('member', 4, null)).report.weekNumber).toBe(4);
});

test('individual projects save under the authenticated student', async () => {
  mockDocs.get('capstone_projects/project').type = 'INDIVIDUAL';
  expect((await save('member', 1, null)).report.ownerId).toBe('member');
  expect((await request('leader', 'list')).reports).toEqual([]);
});
