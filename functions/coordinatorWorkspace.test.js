const mockRequireAccount = jest.fn();
jest.mock('./access', () => ({ requireAccount: mockRequireAccount }));
jest.mock('firebase-functions/v2/https', () => ({
  onCall: (_, run) => ({ run }),
  HttpsError: class extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  },
}));
jest.mock('firebase-admin/auth', () => ({ getAuth: jest.fn() }));

const { coordinatorWorkspace } = require('./coordinatorWorkspace');
const { assignAttendance, attendanceDetail, attendanceClassIn, saveAttendance } = require('./delegatedAttendance');
const { studentPauseDate } = require('./studentPause');

const snapshot = (id, data) => ({ id, exists: Boolean(data), data: () => data });
const photoURL = 'https://example.test/approved.jpg';

test('returns only approved portraits within the assistant’s assigned roster', async () => {
  const users = {
    approved: { role: 'student', photoURL, studentPhoto: { status: 'approved', url: photoURL } },
    pending: { role: 'student', photoURL, studentPhoto: { status: 'pending', url: photoURL } },
    replaced: { roles: ['student'], photoURL, studentPhoto: { status: 'approved', url: 'https://example.test/old.jpg' } },
    unassigned: { role: 'student', photoURL, studentPhoto: { status: 'approved', url: photoURL } },
  };
  const db = {
    doc: path => path === 'classes/class1' ? {
      get: async () => snapshot('class1', { studentIds: Object.keys(users) }),
    } : path,
    getAll: jest.fn(async (...references) => references.slice(0, -1).map(path => {
      const uid = path.split('/').at(-1);
      return snapshot(uid, users[uid]);
    })),
  };
  mockRequireAccount.mockResolvedValue({
    uid: 'assistant',
    user: { role: 'coordinator', coordinatorClassIds: ['class1'], coordinatorStudentIds: ['approved', 'pending', 'replaced'] },
    db,
  });

  await expect(coordinatorWorkspace.run({ data: { action: 'portraits', classId: 'class1' } }))
    .resolves.toEqual({ photos: { approved: photoURL } });
  expect(db.getAll.mock.calls[0]).toEqual([
    'users/approved', 'users/pending', 'users/replaced',
    { fieldMask: ['role', 'roles', 'photoURL', 'studentPhoto'] },
  ]);
  await expect(coordinatorWorkspace.run({ data: { action: 'portraits', classId: 'outside' } }))
    .rejects.toHaveProperty('code', 'permission-denied');
  expect(db.getAll).toHaveBeenCalledTimes(1);
});

test('a Teacher can revoke only the current delegation and saved attendance is preserved', async () => {
  const saved = {
    'users/teacher': { role: 'teacher' }, 'users/assistant': { role: 'coordinator' },
    'classes/class1': { teacherId: 'teacher' },
    'lessons/lesson': { classId: 'class1', attendanceDelegateId: 'assistant',
      studentAttendance: { student: 'present' }, attendanceHandoverPlan: { content: 'Ôn tập' } },
  };
  const read = path => snapshot(path, saved[path]);
  const db = {
    doc: path => ({ path, get: async () => read(path) }),
    runTransaction: handler => handler({
      get: ref => ref.get(), getAll: (...refs) => Promise.all(refs.map(ref => ref.get())),
      update(ref, patch) {
        for (const [field, value] of Object.entries(patch)) {
          if (value?.constructor.name === 'DeleteTransform') delete saved[ref.path][field];
          else saved[ref.path][field] = value;
        }
      },
    }),
  };
  const revoke = { lessonId: 'lesson', assistantId: null, expectedAssistantId: 'assistant' };
  await expect(assignAttendance(db, 'other', revoke)).rejects.toHaveProperty('code', 'permission-denied');
  await expect(assignAttendance(db, 'teacher', { ...revoke, expectedAssistantId: 'someoneElse' })).rejects.toHaveProperty('code', 'aborted');
  await expect(assignAttendance(db, 'teacher', revoke)).resolves.toEqual({ ok: true });
  expect(saved['lessons/lesson']).toMatchObject({ studentAttendance: { student: 'present' }, attendanceHandoverPlan: { content: 'Ôn tập' } });
  expect(saved['lessons/lesson'].attendanceDelegateId).toBeUndefined();
  await expect(attendanceDetail(db, 'assistant', { lessonId: 'lesson' })).rejects.toHaveProperty('code', 'permission-denied');
  await expect(saveAttendance(db, 'assistant', { lessonId: 'lesson', marks: [{ studentId: 'student', previous: 'present', status: 'late' }] }))
    .rejects.toHaveProperty('code', 'permission-denied');
});

test('TA can file a parent inquiry without access to parent accounts and only Admin closes it', async () => {
  const assistant = { role: 'coordinator', coordinatorClassIds: ['class1'], coordinatorStudentIds: ['student'] };
  const saved = {
    'users/assistant': assistant, 'users/admin': { role: 'admin' }, 'users/teacher': { role: 'teacher' },
    'users/student': { role: 'student', displayName: 'Học viên', parentId: 'parent' },
    'users/parent': { role: 'parent', personalEmail: 'parent@example.test', studentId: 'student' },
    'classes/class1': { studentIds: ['student'], teacherId: 'teacher' },
  };
  const doc = path => ({ path, id: path.split('/').at(-1), get: async () => snapshot(path.split('/').at(-1), saved[path]) });
  const db = {
    doc,
    collection: path => ({ doc: id => doc(`${path}/${id}`) }),
    getAll: async (...refs) => Promise.all(refs.filter(ref => ref.path).map(ref => ref.get())),
    runTransaction: handler => handler({
      get: ref => ref.get(), getAll: (...refs) => db.getAll(...refs),
      set(ref, value) { saved[ref.path] = value; },
      update(ref, patch) { Object.assign(saved[ref.path], patch); },
    }),
  };
  async function call(uid, fields) {
    mockRequireAccount.mockResolvedValue({ uid, user: saved[`users/${uid}`], db });
    return coordinatorWorkspace.run({ data: { classId: 'class1', ...fields } });
  }
  expect((await call('assistant', { action: 'directory' })).rows.map(row => row.id)).toEqual(['student']);
  await expect(call('assistant', { action: 'parentDraftRecipients', studentId: 'student' })).rejects.toHaveProperty('code', 'permission-denied');
  await expect(call('assistant', { action: 'resetPassword', userId: 'parent' })).rejects.toHaveProperty('code', 'permission-denied');
  const input = { action: 'supportRequest', kind: 'parent_inquiry', requestId: 'new-request',
    studentId: 'student', subject: 'Hỏi về lịch học', note: 'Nhờ xác nhận lịch học bù.' };
  await expect(call('assistant', { ...input, studentId: 'outside' })).rejects.toHaveProperty('code', 'permission-denied');
  const created = await call('assistant', input);
  await expect(call('assistant', input)).resolves.toEqual(created);
  const decide = { action: 'supportReview', ticketId: created.id, decision: 'resolve', reason: 'Đã xác nhận lịch.' };
  await expect(call('teacher', decide)).rejects.toHaveProperty('code', 'permission-denied');
  await expect(call('admin', decide)).resolves.toEqual({ status: 'resolved', caseId: null });
  expect(saved[`assistantSupportTickets/${created.id}`]).toMatchObject({ kind: 'parent_inquiry', status: 'resolved', reviewerId: 'admin' });
});

test('ClassIn credentials are read only for the assigned TA on the teaching date', async () => {
  const lesson = { classId: 'class1', date: studentPauseDate(new Date()), attendanceDelegateId: 'assistant' };
  const classroom = { className: 'Lớp mẫu', type: 'pathway', classInConfigured: true };
  const credentials = { name: 'ClassIn mẫu', countryCode: '+84', phone: '0123456789', password: 'synthetic' };
  const saved = {
    'users/assistant': { role: 'coordinator' }, 'users/another': { role: 'coordinator' },
    'lessons/lesson': lesson, 'classes/class1': classroom, 'classInCredentials/class1': credentials,
  };
  const read = jest.fn(async path => snapshot(path.split('/').at(-1), saved[path]));
  const db = { doc: path => path, collection: path => ({ doc: id => `${path}/${id}` }),
    runTransaction: operation => operation({ get: read }) };
  const input = { lessonId: 'lesson' };

  await expect(attendanceClassIn(db, 'assistant', input)).resolves.toMatchObject({ state: 'available' });
  expect(read).not.toHaveBeenCalledWith('classInCredentials/class1');
  await expect(attendanceClassIn(db, 'another', { ...input, reveal: true })).rejects.toHaveProperty('code', 'permission-denied');
  await expect(attendanceClassIn(db, 'assistant', { ...input, reveal: true })).resolves.toMatchObject({ state: 'available', account: credentials });
  read.mockClear();
  lesson.date = '2000-01-01';
  await expect(attendanceClassIn(db, 'assistant', { ...input, reveal: true })).resolves.toMatchObject({ state: 'closed' });
  expect(read).not.toHaveBeenCalledWith('classInCredentials/class1');
  lesson.date = studentPauseDate(new Date());
  lesson.status = 'canceled';
  await expect(attendanceClassIn(db, 'assistant', { ...input, reveal: true })).resolves.toMatchObject({ state: 'closed' });
  delete lesson.attendanceDelegateId;
  await expect(attendanceClassIn(db, 'assistant', { ...input, reveal: true })).rejects.toHaveProperty('code', 'permission-denied');
  expect(read).not.toHaveBeenCalledWith('classInCredentials/class1');
});

test('class profile returns schedule and teaching details scoped to the TA', async () => {
  const saved = {
    'classes/class1': { className: 'Lớp mẫu', subjectId: 'python', teacherId: 'teacher',
      type: 'pathway', deliveryMode: 'online', timetable: { day: 'Thứ Bảy', startTime: '18:30', endTime: '20:00' },
      classInConfigured: true, studentIds: ['student', 'another'] },
    'subjects/python': { subjectName: 'Python' },
    'users/teacher': { displayName: 'Teacher Mẫu', email: 'private@example.test' },
  };
  const db = {
    doc: path => ({ path, get: async () => snapshot(path.split('/').at(-1), saved[path]) }),
    getAll: async (...refs) => Promise.all(refs.filter(ref => ref.path).map(ref => ref.get())),
  };
  mockRequireAccount.mockResolvedValue({
    uid: 'assistant', db,
    user: { role: 'coordinator', coordinatorClassIds: ['class1'], coordinatorStudentIds: ['student'] },
  });
  const result = await coordinatorWorkspace.run({ data: { action: 'classProfile', classId: 'class1' } });
  expect(result).toMatchObject({
    name: 'Lớp mẫu', studentCount: 1, subjectName: 'Python', teachers: [{ displayName: 'Teacher Mẫu' }],
    classroom: { timetable: { day: 'Thứ Bảy', startTime: '18:30', endTime: '20:00' } },
  });
  expect(result.classroom).not.toHaveProperty('classInConfigured');
  expect(result.classroom).not.toHaveProperty('studentIds');
  expect(result.teachers[0]).not.toHaveProperty('email');
  await expect(coordinatorWorkspace.run({ data: { action: 'classProfile', classId: 'outside' } }))
    .rejects.toHaveProperty('code', 'permission-denied');
});
