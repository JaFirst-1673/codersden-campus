const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Timestamp, GeoPoint, v1 } = require('firebase-admin/firestore');
const access = require('./access');
const { HttpsError } = require('firebase-functions/v2/https');

access.requireAccount = async (request, roles) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Login required');
  if (!roles.includes(request.auth.role)) throw new HttpsError('permission-denied', 'Admins only');
  return { db: request.db, uid: request.auth.uid, user: { displayName: 'Admin thử' } };
};
const { databaseConsoleHandler: call, pack, unpack } = require('./databaseConsole');

test('admin is required and a codec retains Firestore type information and masks secrets', async () => {
  await assert.rejects(call({ data: { action:'catalog' } }), { code:'unauthenticated' });
  await assert.rejects(call({ auth: { role:'coordinator' }, data: { action:'catalog' } }), { code:'permission-denied' });
  const timestamp = new Timestamp(123, 456);
  assert.ok(unpack(pack(timestamp)).isEqual(timestamp));
  const point = new GeoPoint(10, 106);
  assert.ok(unpack(pack(point)).isEqual(point));
  assert.deepEqual(unpack(pack(Buffer.from('text'))), Buffer.from('text'));
  assert.deepEqual(pack({ apiKey:'example-secret', profile: { password:'example-password' } }),
    { apiKey: { $firestore:'redacted', value:null }, profile: { password: { $firestore:'redacted', value:null } } });
});

function fakeDatabase(initial) {
  const map = new Map(Object.entries(initial));
  let id = 0;
  const doc = path => {
    const parts = path.split('/');
    return { path, id: parts.at(-1), parent: { path: parts.slice(0, -1).join('/') },
      get: async () => snapshot(path), listCollections: async () => [] };
  };
  const snapshot = path => ({
    ref: doc(path), id: path.split('/').at(-1), exists: map.has(path),
    data: () => map.get(path), updateTime: new Timestamp(100, 1),
  });
  const db = {
    projectId: 'test', databaseId: '(default)',
    doc,
    collection: path => ({ doc: key => doc(`${path}/${key || `auto${++id}`}`) }),
    listCollections: async () => [{ path:'classes' }, { path:'subjects' }],
    getAll: async (...refs) => refs.slice(0, -1).map(ref => snapshot(ref.path)),
    runTransaction: async run => {
      const writes = [];
      await run({
        get: async ref => snapshot(ref.path),
        create: (ref, fields) => writes.push(() => map.set(ref.path, fields)),
        set: (ref, fields) => writes.push(() => map.set(ref.path, fields)),
        delete: ref => writes.push(() => map.delete(ref.path)),
      });
      for (const write of writes) write();
    },
  };
  return { map, request: data => call({ db, data, auth: { role:'admin', uid:'a' } }) };
}

test('browse roots, display relationships, reject stale edits, and delete/restore with a server audit entry', async () => {
  const { map, request } = fakeDatabase({
    'subjects/math': { subjectName:'Toán học' },
    'classes/c1': { className:'Lớp mẫu', subjectId:'math', startedAt: new Timestamp(9, 123) },
  });
  assert.deepEqual(await request({ action:'catalog' }), { collections:['classes','subjects'] });
  const record = await request({ action:'read', path:'classes/c1' });
  assert.equal(record.title, 'Lớp mẫu');
  assert.equal(record.names['subjects/math'], 'Toán học');
  await assert.rejects(request({ action:'edit', path:'classes/c1', revision:'old', fields:{} }), { code:'aborted' });
  await request({ action:'edit', path:'classes/c1', revision:record.revision,
    fields: { ...record.data, className:'Lớp đã sửa' } });
  assert.ok(map.get('classes/c1').startedAt.isEqual(new Timestamp(9,123)));
  await assert.rejects(request({ action:'delete', path:'classes/c1', revision:record.revision, confirmation:'other' }), { code:'invalid-argument' });
  await request({ action:'delete', path:'classes/c1', revision:record.revision, confirmation:'c1' });
  assert.equal(map.has('classes/c1'), false);
  const trash = [...map.keys()].find(key => key.startsWith('_trash/'));
  await request({ action:'restore', id:trash.split('/')[1] });
  assert.equal(map.get('classes/c1').className, 'Lớp đã sửa');
  assert.equal([...map.keys()].filter(key => key.startsWith('admin_audit_log/')).length, 3);
  await assert.rejects(request({ action:'create', path:'privacyConsents/private/versions', fields:{} }),
    { code:'permission-denied' });
});

test('list and search show linked work names independently of student and class fields', async t => {
  const { map, request } = fakeDatabase({
    'submissions/current': { studentId: 's1', teacherId: 't1', classId: 'c1', subjectId: 'm1', assignmentId: 'a1' },
    'submissions/old': { studentId: 'missing', studentName: 'Học viên cũ', classId: 'c1',
      assignmentId: 'missing', assignmentTitle: 'Bài tập lưu từ trước' },
    'examResults/r1': { studentId: 's1', examId: 'e1' },
    'notifications/n1': { assignmentId: 'missing', context: { resourceType: 'assignment', resourceTitle: 'Tên bài trong thông báo' } },
    'users/s1': { fullName: 'Học viên mẫu' },
    'classes/c1': { className: 'Lớp 0011' },
    'assignments/a1': { title: 'Luyện tuyển sinh chuyên Tin' },
    'exams/e1': { title: 'Thi cuối học phần' },
  });
  t.mock.method(v1.FirestoreClient.prototype, 'listDocuments', async ({ parent, collectionId }) => [
    [...map.keys()].filter(key => key.split('/')[0] === collectionId)
      .map(key => ({ name: `${parent}/${key}` })),
  ]);
  const submissions = await request({ action: 'list', path: 'submissions' });
  assert.deepEqual(submissions.records.map(row => row.title), ['Học viên mẫu', 'Học viên cũ']);
  assert.equal(submissions.names['classes/c1'], 'Lớp 0011');
  assert.deepEqual(submissions.records.map(row => row.relatedWorkTitles), [
    { assignmentId: 'Luyện tuyển sinh chuyên Tin' },
    { assignmentId: 'Bài tập lưu từ trước' },
  ]);
  const search = await request({ action: 'search', path: 'submissions', term: 'luyen tuyen sinh' });
  assert.deepEqual(search.records.map(row => row.id), ['current']);
  const byClass = await request({ action: 'search', path: 'submissions', term: '0011' });
  assert.deepEqual(byClass.records.map(row => row.title), ['Học viên mẫu', 'Học viên cũ']);
  const exams = await request({ action: 'list', path: 'examResults' });
  assert.equal(exams.records[0].relatedWorkTitles.examId, 'Thi cuối học phần');
  const notifications = await request({ action: 'read', path: 'notifications/n1' });
  assert.equal(notifications.relatedWorkTitles.assignmentId, 'Tên bài trong thông báo');
});
