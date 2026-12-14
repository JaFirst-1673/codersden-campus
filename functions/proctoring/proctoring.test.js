const mockDocs = new Map();
const mockFiles = new Map();
const photoURL = 'https://example.test/approved.jpg';
const studentProfile = { role: 'student', deviceLogin: 1, deviceRevision: 'test', studentProfileComplete: true, studentProfileVersion: 2, photoURL, studentPhoto: { status: 'approved', url: photoURL } };
const mockCollection = (path, filters = []) => ({
    doc: key => mockRef(`${path}/${key}`),
    where: (field, op, value) => mockCollection(path, [...filters, [field, op, value]]),
    get: async () => ({ docs: [...mockDocs.entries()].filter(([key, value]) => key.startsWith(path + '/') && !key.slice(path.length + 1).includes('/') && filters.every(([field, op, expected]) => op === 'in' ? expected.includes(value[field]) : value[field] === expected)).map(([key, value]) => ({ id: key.slice(path.length + 1), data: () => value })) }),
});
const mockRef = path => ({
    path,
    get: async () => ({ exists: mockDocs.has(path), data: () => mockDocs.get(path) }),
    set: async (value, options) => mockDocs.set(path, options?.merge ? { ...mockDocs.get(path), ...value } : value),
    create: async value => { if (mockDocs.has(path)) throw Object.assign(new Error(), { code: 6 }); mockDocs.set(path, value); },
    update: async value => mockDocs.set(path, { ...mockDocs.get(path), ...value }),
    collection: name => mockCollection(`${path}/${name}`),
});
jest.mock('firebase-functions/v2/https', () => ({ onCall: (_, handler) => handler,
    HttpsError: jest.requireActual('firebase-functions/v2/https').HttpsError,
}));
jest.mock('firebase-admin/firestore', () => ({
    getFirestore: () => ({ doc: path => mockRef(path), runTransaction: async callback => callback({
        get: r => r.get(), set: (r, v, options) => r.set(v, options), create: (r, v) => r.create(v), update: (r, v) => r.update(v),
    }) }),
}), { virtual: true });
jest.mock('firebase-admin/storage', () => ({
    getStorage: () => ({ bucket: () => ({ file: path => ({ save: async buffer => mockFiles.set(path, buffer), download: async () => [mockFiles.get(path)] }) }) }),
}), { virtual: true });
const { examMonitoring } = require('./index');
const { canMonitor, canAttend } = require('./policy');
const request = (action, data = {}, uid = 'teacher') => examMonitoring({ auth: { token: { campusLogin: 1, campusSession: "test" }, uid }, data: { examId: 'exam1', action, ...data } });
beforeEach(() => {
    mockDocs.clear(); mockFiles.clear();
    mockDocs.set('exams/exam1', { classId: 'class1', teacherId: 'teacher', screenMonitorPeerId: 'monitor' });
    mockDocs.set('classes/class1', { studentIds: ['student'], teacherIds: ['teacher'] });
    mockDocs.set('users/teacher', { roles: ['teacher'] });
    mockDocs.set('users/stranger', { role: 'teacher' });
    mockDocs.set('users/student', { ...studentProfile, displayName: 'An' });
    for (const uid of ['teacher', 'stranger', 'student', 'other', 'admin']) mockDocs.set(`privacyConsents/${uid}/versions/2026-11-24`, { acceptedAt: Date.now() });
});
test('requires login and rejects unrelated teacher and student event writes', async () => {
    await expect(examMonitoring({ data: {} })).rejects.toHaveProperty('code', 'unauthenticated');
    await expect(request('report', {}, 'stranger')).rejects.toHaveProperty('code', 'permission-denied');
    await expect(request('saveEvent', {}, 'student')).rejects.toHaveProperty('code', 'permission-denied');
});
test('monitoring requires a receipt for the active privacy policy version', async () => {
    mockDocs.delete('privacyConsents/student/versions/2026-11-24');
    await expect(request('prepare', {}, 'student')).rejects.toHaveProperty('code', 'failed-precondition');
});
test('policy permits assigned teachers and administrators, not unassigned staff or parents', () => {
    expect(canMonitor('x', { roles: ['admin'] }, {}, {})).toBe(true);
    expect(canMonitor('x', { roles: ['teacher'] }, {}, {})).toBe(false);
    expect(canAttend('x', { role: 'parent' }, {}, { studentIds: ['x'] })).toBe(false);
});
test('preflight creates only a preflight record and preserves an active attempt', async () => {
    await request('prepare', {}, 'student');
    expect(mockDocs.get('examResults/exam1_student').status).toBe('preflight');
    expect(mockDocs.get('examResults/exam1_student').startedAt).toBeUndefined();
    mockDocs.set('examResults/exam1_student', { status: 'in_progress', startedAt: 'unchanged', answers: { mcAnswers: ['A'] } });
    await request('prepare', {}, 'student');
    expect(mockDocs.get('examResults/exam1_student').startedAt).toBe('unchanged');
    expect(mockDocs.get('examResults/exam1_student').answers.mcAnswers).toEqual(['A']);
});
test('persists evidence and idempotently retries without overwriting review', async () => {
    const payload = { studentId: 'student', eventId: 'student_TAB_1', type: 'TAB', count: 1, image: Buffer.from([255,216,255,217]).toString('base64') };
    await request('saveEvent', payload);
    expect(mockFiles.size).toBe(1);
    const saved = await request('review', { eventId: payload.eventId, review: 'allowed', note: 'Được phép đổi tab', expectedVersion: 0 });
    const retried = await request('saveEvent', payload);
    expect(retried.review).toBe('allowed');
    expect(retried.reviewedAt).toBe(saved.reviewedAt);
});
test('camera evidence requires an active consented attempt and is reviewed by assigned staff', async () => {
    mockDocs.get('exams/exam1').requireCamera = true;
    const payload = { eventId: 'frame-1', reason: 'focus_lost', image: Buffer.from([255,216,255,217]).toString('base64') };
    await expect(request('cameraEvidence', payload, 'student')).rejects.toHaveProperty('code', 'failed-precondition');
    await request('cameraConsent', {}, 'student');
    const path = 'examResults/exam1_student';
    expect(mockDocs.get(path)).toMatchObject({ status: 'preflight', cameraConsentAt: expect.any(Number) });
    await expect(request('cameraEvidence', payload, 'student')).rejects.toHaveProperty('code', 'failed-precondition');
    mockDocs.get(path).status = 'in_progress';
    await expect(request('cameraEvidence', { ...payload, studentId: 'other' }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    const saved = await request('cameraEvidence', payload, 'student');
    expect(saved).toEqual({ id: expect.any(String), saved: true });
    const event = mockDocs.get(`examMonitoring/exam1/events/${saved.id}`);
    expect(event).toMatchObject({ source: 'camera', reason: 'focus_lost', type: 'CAMERA', studentId: 'student', review: 'unreviewed' });
    expect(mockFiles.get(event.imagePath)).toEqual(Buffer.from(payload.image, 'base64'));
    await expect(request('image', { eventId: saved.id }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    await expect(request('image', { eventId: saved.id }, 'stranger')).rejects.toHaveProperty('code', 'permission-denied');
    expect(await request('image', { eventId: saved.id })).toEqual({ image: payload.image });
    await request('review', { eventId: saved.id, review: 'reviewed', note: 'Ghi chú của giáo viên' });
    expect(await request('cameraEvidence', payload, 'student')).toEqual(saved);
    await expect(request('cameraEvidence', { ...payload, eventId: 'burst' }, 'student')).rejects.toHaveProperty('code', 'resource-exhausted');
    mockDocs.get(path).submissionState = 'pending';
    await expect(request('cameraEvidence', { ...payload, eventId: 'after-submit' }, 'student')).rejects.toHaveProperty('code', 'failed-precondition');
});
test('teachers can archive a flagged camera frame when camera is configured', async () => {
    mockDocs.get('exams/exam1').requireCamera = true;
    mockDocs.set('examResults/exam1_student', { status: 'in_progress', cameraConsentAt: 123 });
    const evidence = await request('saveEvent', { eventId: 'static-1', source: 'camera', type: 'CAMERA', reason: 'advanced_static', count: 1, studentId: 'student', captureError: 'Camera bị gián đoạn' });
    expect(evidence).toMatchObject({ source: 'camera', reason: 'advanced_static', imagePath: null, review: 'unreviewed' });
    const manual = await request('saveEvent', { eventId: 'manual-1', source: 'camera', type: 'MANUAL', count: 1, studentId: 'student', note: 'Kiểm tra lại' });
    expect(manual).toMatchObject({ source: 'camera', reason: 'manual', review: 'check', note: 'Kiểm tra lại' });
});

test('saves screen and camera as separate private files of one event and supports old events', async () => {
    mockDocs.get('exams/exam1').requireCamera = true;
    mockDocs.set('examResults/exam1_student', { status: 'in_progress', cameraConsentAt: 123 });
    const image = Buffer.from([255,216,1,255,217]).toString('base64');
    const screenImage = Buffer.from([255,216,2,255,217]).toString('base64');
    const payload = { eventId: 'paired', source: 'camera', type: 'MANUAL', count: 1, studentId: 'student',
        capturedAt: 500, screenCapturedAt: 520, image, screenImage };
    await expect(request('saveEvent', { ...payload, screenImage: 'invalid' })).rejects.toHaveProperty('code', 'invalid-argument');
    expect(mockFiles.size).toBe(0);
    const event = await request('saveEvent', payload);
    expect(event).toMatchObject({ capturedAt: 500, screenCapturedAt: 520, imagePath: expect.any(String), screenImagePath: expect.any(String) });
    expect(mockFiles.size).toBe(2);
    expect(await request('image', { eventId: 'paired' })).toEqual({ image });
    expect(await request('image', { eventId: 'paired', frame: 'screen' })).toEqual({ image: screenImage });
    await expect(request('image', { eventId: 'paired', frame: 'screen' }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    const partial = await request('saveEvent', { ...payload, eventId: 'screen-only', image: null, capturedAt: null, captureError: 'Camera mất tín hiệu.' });
    expect(partial).toMatchObject({ imagePath: null, screenImagePath: expect.any(String), captureError: 'Camera mất tín hiệu.' });
    expect(await request('image', { eventId: 'screen-only', frame: 'screen' })).toEqual({ image: screenImage });
    await request('saveEvent', { eventId: 'legacy', type: 'TAB', count: 1, studentId: 'student', image });
    expect(await request('image', { eventId: 'legacy' })).toEqual({ image });
    await expect(request('image', { eventId: 'legacy', frame: 'screen' })).rejects.toHaveProperty('code', 'not-found');
});
test('stale review cannot overwrite another reviewer', async () => {
    await request('saveEvent', { studentId: 'student', eventId: 'e1', type: 'TAB', count: 1 });
    await request('review', { eventId: 'e1', review: 'reviewed', note: '', expectedVersion: 0 });
    await expect(request('review', { eventId: 'e1', review: 'check', note: '', expectedVersion: 0 })).rejects.toHaveProperty('code', 'aborted');
});
test('messages are private and only the recipient can acknowledge', async () => {
    await request('send', { studentId: 'student', messageId: 'm1', text: 'Bật chia sẻ' });
    await expect(request('ack', { messageId: 'm1' })).rejects.toHaveProperty('code', 'permission-denied');
    await request('ack', { messageId: 'm1' }, 'student');
    expect(mockDocs.get('examMonitoring/exam1/messages/m1').readAt).toEqual(expect.any(Number));
    await expect(request('inbox', { studentId: 'teacher' }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
});
test('rejects a stale monitor and caps observation gaps instead of counting hours offline', async () => {
    await expect(request('health', { studentId: 'student', state: 'receiving', monitorPeerId: 'old' })).rejects.toHaveProperty('code', 'failed-precondition');
    mockDocs.set('examMonitoring/exam1/health/student', { state: 'disconnected', monitorPeerId: 'monitor', updatedAt: Date.now() - 3600000, totals: {} });
    await request('health', { studentId: 'student', state: 'receiving', monitorPeerId: 'monitor', peerId: 'peer1' });
    expect(mockDocs.get('examMonitoring/exam1/health/student').totals.disconnected || 0).toBe(0);
});
test('rejects path injection and invalid image payload', async () => {
    await expect(request('saveEvent', { studentId: 'student', eventId: '../other', type: 'TAB', count: 1 })).rejects.toHaveProperty('code', 'invalid-argument');
    await expect(request('saveEvent', { studentId: 'student', eventId: 'e1', type: 'TAB', count: 1, image: 'not-an-image' })).rejects.toHaveProperty('code', 'invalid-argument');
});

test('records connection transitions once, including a new sharing peer', async () => {
    const payload = { studentId: 'student', state: 'receiving', monitorPeerId: 'monitor', peerId: 'peer1' };
    await request('health', payload);
    await request('health', payload);
    const history = () => [...mockDocs.entries()].filter(([key]) => key.includes('/connections/')).map(([,value]) => value);
    // Same millisecond counts as a continuous observation too.
    expect(history()).toHaveLength(1);
    await request('health', { ...payload, state: 'disconnected' });
    await request('health', { ...payload, peerId: 'peer2' });
    expect(history()).toHaveLength(3);
    expect(history()[2]).toMatchObject({ state: 'receiving', peerChanged: true, previousPeerId: 'peer1' });
});
test('focus commands require assigned teacher and active monitor', async () => {
    await expect(request('focus', { focusStudentId: 'student', monitorPeerId: 'monitor' }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    await expect(request('focus', { focusStudentId: 'student', monitorPeerId: 'old' })).rejects.toHaveProperty('code', 'failed-precondition');
    await request('focus', { focusStudentId: 'student', monitorPeerId: 'monitor' });
    expect(mockDocs.get('exams/exam1').screenFocus.studentId).toBe('student');
    await request('focus', { focusStudentId: null, monitorPeerId: 'monitor' });
    expect(mockDocs.get('exams/exam1').screenFocus.studentId).toBeNull();
});
test('students can report only their own source and cannot read connection history', async () => {
    await request('source', { source: 'window' }, 'student');
    expect(mockDocs.get('examResults/exam1_student').screenSource.source).toBe('window');
    await expect(request('source', { source: 'window', studentId: 'teacher' }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    await expect(request('connections', {}, 'student')).rejects.toHaveProperty('code', 'permission-denied');
});


test('time extension is atomic and idempotent, preserves answers and skips submitted attempts', async () => {
    mockDocs.set('examResults/exam1_student', { status: 'in_progress', answers: { mcAnswers: ['A'] }, extraTimeSeconds: 60 });
    mockDocs.set('examMonitoring/exam1/controls/student', { extraTimeSeconds: 60 });
    const command = { operationId: 'op1', kind: 'extend', minutes: 5, target: 'all', text: 'Bù mất mạng' };
    await request('operate', command);
    await request('operate', command);
    expect(mockDocs.get('examResults/exam1_student').extraTimeSeconds).toBe(360);
    expect(mockDocs.get('examResults/exam1_student').answers.mcAnswers).toEqual(['A']);
    mockDocs.get('examResults/exam1_student').status = 'completed';
    const result = await request('operate', { ...command, operationId: 'op2' });
    expect(result.applied).toEqual([]);
    expect(result.skipped).toEqual(['student']);
});
test('students cannot issue commands and invalid targets/minutes cannot mutate data', async () => {
    const command = { operationId: 'op1', kind: 'extend', minutes: 5, target: 'all', text: 'Lý do' };
    await expect(request('operate', command, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    await expect(request('operate', { ...command, target: 'stranger' })).rejects.toHaveProperty('code', 'invalid-argument');
    await expect(request('operate', { ...command, minutes: -1 })).rejects.toHaveProperty('code', 'invalid-argument');
});
test('leave permission has an expiry and submission request never completes the attempt', async () => {
    mockDocs.set('examResults/exam1_student', { status: 'in_progress' });
    await request('operate', { operationId: 'leave1', kind: 'leave', minutes: 2, target: 'student', text: 'Mở tài liệu' });
    const result = mockDocs.get('examResults/exam1_student');
    expect(result.leavePermission.until - result.leavePermission.from).toBe(120000);
    await request('operate', { operationId: 'submit1', kind: 'submit', target: 'all', text: 'Nộp bài' });
    expect(mockDocs.get('examResults/exam1_student').status).toBe('in_progress');
    expect(mockDocs.get('examMonitoring/exam1/messages/submit1_student').kind).toBe('submit');
});
test('question notices preserve question indices and original answers, and can restore scoring', async () => {
    mockDocs.get('exams/exam1').mcQuestions = [{ correctAnswer: 'A' }];
    const command = { operationId: 'q1', kind: 'question', questionType: 'MC', questionIndex: 0, excluded: true, text: 'Đề lỗi' };
    await request('operate', command);
    expect(mockDocs.get('exams/exam1').questionNotices.MC_0.excluded).toBe(true);
    expect(mockDocs.get('exams/exam1').mcQuestions).toEqual([{ correctAnswer: 'A' }]);
    await request('operate', { ...command, operationId: 'q2', excluded: false });
    expect(mockDocs.get('exams/exam1').questionNotices.MC_0.excluded).toBe(false);
});
test('announcement creates a private acknowledgement record per class member', async () => {
    await request('operate', { operationId: 'notice1', kind: 'announce', target: 'all', text: 'Còn 10 phút' });
    expect(mockDocs.get('examMonitoring/exam1/messages/notice1_student')).toMatchObject({ readAt: null, text: 'Còn 10 phút', studentId: 'student' });
});


test('students create one pending request per kind and cannot operate on another identity', async () => {
    mockDocs.set('examResults/exam1_student', { status: 'in_progress' });
    const payload = { requestId: 'r1', kind: 'help', text: 'Em không tải được đề' };
    await request('requestHelp', payload, 'student');
    await request('requestHelp', payload, 'student');
    expect(mockDocs.get('examMonitoring/exam1/requests/r1').status).toBe('pending');
    await expect(request('requestHelp', { ...payload, requestId: 'r2' }, 'student')).rejects.toHaveProperty('code', 'failed-precondition');
    await expect(request('requestHelp', { ...payload, studentId: 'teacher' }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    await expect(request('resolveRequest', { requestId: 'r1', status: 'resolved' }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    await request('resolveRequest', { requestId: 'r1', status: 'working' });
    await request('resolveRequest', { requestId: 'r1', status: 'resolved' });
    await request('requestHelp', { ...payload, requestId: 'r2' }, 'student');
    expect(mockDocs.get('examMonitoring/exam1/requests/r2').status).toBe('pending');
});
test('leave request grants nothing until approval; approval retries do not extend the expiry', async () => {
    mockDocs.set('examResults/exam1_student', { status: 'in_progress' });
    await request('requestHelp', { requestId: 'leave', kind: 'leave', text: 'Tra tài liệu', minutes: 2 }, 'student');
    expect(mockDocs.has('examMonitoring/exam1/controls/student')).toBe(false);
    await request('resolveRequest', { requestId: 'leave', status: 'approved' });
    const permission = mockDocs.get('examMonitoring/exam1/controls/student').leavePermission;
    expect(permission.until - permission.from).toBe(120000);
    await request('resolveRequest', { requestId: 'leave', status: 'approved' });
    expect(mockDocs.get('examMonitoring/exam1/controls/student').leavePermission.until).toBe(permission.until);
    await request('operate', { operationId: 'revoke1', kind: 'revoke', target: 'student', text: 'Quay lại bài' });
    expect(mockDocs.get('examMonitoring/exam1/controls/student').leavePermission.revoked).toBe(true);
    expect(mockDocs.get('examResults/exam1_student').status).toBe('in_progress');
});
test('cannot approve leave for a submitted attempt or let unrelated teachers handle requests', async () => {
    mockDocs.set('examResults/exam1_student', { status: 'in_progress' });
    await request('requestHelp', { requestId: 'leave', kind: 'leave', text: 'Xin phép', minutes: 1 }, 'student');
    mockDocs.get('examResults/exam1_student').status = 'completed';
    await expect(request('resolveRequest', { requestId: 'leave', status: 'approved' })).rejects.toHaveProperty('code', 'failed-precondition');
    await expect(request('resolveRequest', { requestId: 'leave', status: 'rejected' }, 'stranger')).rejects.toHaveProperty('code', 'permission-denied');
});
test('unread reminders preserve read receipts and never duplicate reminders on retry', async () => {
    mockDocs.get('classes/class1').studentIds.push('student2');
    await request('operate', { operationId: 'group', kind: 'announce', target: 'all', text: 'Còn 5 phút' });
    mockDocs.get('examMonitoring/exam1/messages/group_student').readAt = 123;
    const payload = { groupId: 'group', operationId: 'reminder1' };
    const outcome = await request('remindUnread', payload);
    expect(outcome.applied).toEqual(['student2']);
    await request('remindUnread', payload);
    expect(mockDocs.get('examMonitoring/exam1/messages/group_student').readAt).toBe(123);
    expect(mockDocs.get('examMonitoring/exam1/messages/group_student').reminderCount).toBeUndefined();
    expect(mockDocs.get('examMonitoring/exam1/messages/group_student2').reminderCount).toBe(1);
});
test('incident and compensation share a single idempotent operation', async () => {
    mockDocs.set('examResults/exam1_student', { status: 'in_progress', answers: { mcAnswers: ['A'] } });
    const payload = { operationId: 'incident1', kind: 'incident', target: 'student', minutes: 3, text: 'Mất mạng 3 phút' };
    await request('operate', payload); await request('operate', payload);
    expect(mockDocs.get('examMonitoring/exam1/controls/student').extraTimeSeconds).toBe(180);
    expect(mockDocs.get('examMonitoring/exam1/operations/incident1')).toMatchObject({ kind: 'incident', text: 'Mất mạng 3 phút', applied: ['student'] });
    expect(mockDocs.get('examResults/exam1_student').answers.mcAnswers).toEqual(['A']);
});

test('reshare is a request only, idempotent and excludes completed attempts', async () => {
    mockDocs.set('examResults/exam1_student', { status: 'in_progress', screenPeerId: 'keep-peer', answers: { mcAnswers: ['A'] } });
    const payload = { operationId: 'share1', kind: 'reshare', target: 'student', text: 'Chọn lại màn hình' };
    await request('operate', payload); await request('operate', payload);
    expect(mockDocs.get('examMonitoring/exam1/messages/share1_student').kind).toBe('reshare');
    expect(mockDocs.get('examResults/exam1_student').screenPeerId).toBe('keep-peer');
    expect(mockDocs.get('examResults/exam1_student').answers.mcAnswers).toEqual(['A']);
    mockDocs.get('examResults/exam1_student').status = 'completed';
    expect((await request('operate', { ...payload, operationId: 'share2' })).applied).toEqual([]);
});
test('withdrawal preserves read receipts and atomically sends a new replacement and notice to every recipient', async () => {
    await request('operate', { operationId: 'old', kind: 'announce', target: 'all', text: 'Thông báo sai' });
    mockDocs.get('examMonitoring/exam1/messages/old_student').readAt = 123;
    const payload = { groupId: 'old', operationId: 'withdraw1', reason: 'Gửi nhầm', replacement: 'Nội dung đúng' };
    await request('withdrawAnnouncement', payload);
    await request('withdrawAnnouncement', payload);
    expect(mockDocs.get('examMonitoring/exam1/messages/old_student')).toMatchObject({ readAt: 123, text: 'Thông báo sai', revokeReason: 'Gửi nhầm', revokedAt: expect.any(Number) });
    expect(mockDocs.get('examMonitoring/exam1/messages/withdraw1_student')).toMatchObject({ kind: 'withdrawal', readAt: null });
    expect(mockDocs.get('examMonitoring/exam1/messages/withdraw1_replacement_student')).toMatchObject({ kind: 'announce', text: 'Nội dung đúng', readAt: null });
    await expect(request('remindUnread', { groupId: 'old', operationId: 'remindRevoked' })).rejects.toHaveProperty('code', 'failed-precondition');
    await expect(request('withdrawAnnouncement', { ...payload, operationId: 'withdraw2' })).rejects.toHaveProperty('code', 'failed-precondition');
});
test('withdrawal without replacement still notifies readers and is forbidden to students', async () => {
    await request('operate', { operationId: 'old', kind: 'announce', target: 'all', text: 'Sai' });
    const payload = { groupId: 'old', operationId: 'withdraw1', reason: 'Hủy', replacement: '' };
    await expect(request('withdrawAnnouncement', payload, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    await request('withdrawAnnouncement', payload);
    expect(mockDocs.has('examMonitoring/exam1/messages/withdraw1_student')).toBe(true);
    expect(mockDocs.has('examMonitoring/exam1/operations/withdraw1_replacement')).toBe(false);
});

test('correction previews the new deadline, preserves unrelated time grants and is idempotent', async () => {
    mockDocs.get('exams/exam1').durationMinutes = 60;
    mockDocs.set('examResults/exam1_student', { status: 'in_progress', startedAt: '2026-11-16T00:00:00.000Z' });
    await request('operate', { operationId: 'grant1', kind: 'extend', target: 'student', minutes: 10, text: 'Cộng nhầm' });
    await request('operate', { operationId: 'grant2', kind: 'extend', target: 'student', minutes: 3, text: 'Lần khác' });
    const payload = { operationId: 'fix1', sourceId: 'grant1', target: 'student', minutes: 2, reason: 'Sửa lại' };
    const preview = await request('previewTimeCorrection', payload);
    expect(preview.rows[0]).toMatchObject({ oldMinutes: 10, newMinutes: 2, extra: 780, newExtra: 300 });
    expect(mockDocs.get('examMonitoring/exam1/controls/student').extraTimeSeconds).toBe(780);
    await request('correctTime', { ...payload, fingerprint: preview.fingerprint });
    await request('correctTime', { ...payload, fingerprint: preview.fingerprint });
    expect(mockDocs.get('examMonitoring/exam1/controls/student').extraTimeSeconds).toBe(300);
    expect(mockDocs.get('examMonitoring/exam1/operations/grant1').correctedMinutes.student).toBe(2);
});
test('correction cannot use a stale preview after new time is granted', async () => {
    mockDocs.get('exams/exam1').durationMinutes = 60;
    mockDocs.set('examResults/exam1_student', { status: 'in_progress', startedAt: '2026-11-16T00:00:00.000Z' });
    await request('operate', { operationId: 'grant', kind: 'extend', target: 'student', minutes: 5, text: 'Lý do' });
    const payload = { operationId: 'fix', sourceId: 'grant', target: 'student', minutes: 1, reason: 'Sửa' };
    const preview = await request('previewTimeCorrection', payload);
    mockDocs.get('examMonitoring/exam1/controls/student').extraTimeSeconds += 60;
    await expect(request('correctTime', { ...payload, fingerprint: preview.fingerprint })).rejects.toHaveProperty('code', 'failed-precondition');
});
test('support replies are private, deduplicated and retain the full conversation', async () => {
    mockDocs.set('examResults/exam1_student', { status: 'in_progress' });
    await request('requestHelp', { requestId: 'r', kind: 'help', text: 'Lỗi đề' }, 'student');
    await request('replyRequest', { requestId: 'r', replyId: 't1', text: 'Em thử câu khác' });
    await request('replyRequest', { requestId: 'r', replyId: 's1', text: 'Được rồi' }, 'student');
    await request('replyRequest', { requestId: 'r', replyId: 's1', text: 'Được rồi' }, 'student');
    expect(mockDocs.get('examMonitoring/exam1/requests/r').replies.map(r => r.role)).toEqual(['teacher','student']);
    mockDocs.set('users/other', { ...studentProfile }); mockDocs.get('classes/class1').studentIds.push('other');
    await expect(request('replyRequest', { requestId: 'r', replyId: 'x', text: 'Xem lén' }, 'other')).rejects.toHaveProperty('code', 'permission-denied');
});
test('save verification requires a persisted receipt marker and cannot overwrite answers', async () => {
    mockDocs.set('examResults/exam1_student', { status: 'in_progress', answers: { mcAnswers: ['A'] } });
    await request('requestSave', { target: 'student', operationId: 'check1' });
    await request('saveCheckResult', { checkId: 'check1', ok: true }, 'student');
    expect(mockDocs.get('examMonitoring/exam1/saveChecks/check1').status).toBe('failed');
    await request('requestSave', { target: 'student', operationId: 'check2' });
    mockDocs.get('examResults/exam1_student').saveCheckReceipts = { check2: true };
    await request('saveCheckResult', { checkId: 'check2', ok: true }, 'student');
    expect(mockDocs.get('examMonitoring/exam1/saveChecks/check2').status).toBe('saved');
    expect(mockDocs.get('examResults/exam1_student').answers.mcAnswers).toEqual(['A']);
});
test('pins persist after completion and only staff can manage them or request saves', async () => {
    await request('pinTask', { target: 'student', operationId: 'pin1', text: 'Kiểm tra câu 4', done: false });
    await request('pinTask', { target: 'student', operationId: 'pin2', text: '', done: true });
    expect(mockDocs.get('examMonitoring/exam1/pins/student')).toMatchObject({ text: 'Kiểm tra câu 4', done: true });
    await expect(request('pinTask', { target: 'student', operationId: 'pin3', text: 'Sửa', done: false }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    await expect(request('requestSave', { target: 'student', operationId: 's' }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
});

test('presence requires an active student, is owner-only, and preserves first response on retries', async () => {
    await expect(request('requestPresence', { target: 'student', operationId: 'presence1' })).rejects.toHaveProperty('code', 'failed-precondition');
    mockDocs.set('examResults/exam1_student', { status: 'in_progress' });
    await expect(request('requestPresence', { target: 'student', operationId: 'presence1' }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    await request('requestPresence', { target: 'student', operationId: 'presence1' });
    await expect(request('confirmPresence', { operationId: 'presence1' })).rejects.toHaveProperty('code', 'permission-denied');
    await request('confirmPresence', { operationId: 'presence1' }, 'student');
    const first = mockDocs.get('examMonitoring/exam1/presence/presence1').confirmedAt;
    await request('confirmPresence', { operationId: 'presence1' }, 'student');
    await request('requestPresence', { target: 'student', operationId: 'presence1' });
    expect(mockDocs.get('examMonitoring/exam1/presence/presence1').confirmedAt).toBe(first);
});
test('teacher support attachment is persistent, retry-safe and private to the request owner', async () => {
    mockDocs.set('examMonitoring/exam1/requests/q1', { studentId: 'student', status: 'working', text: 'Hỗ trợ', replies: [] });
    const payload = { requestId: 'q1', replyId: 'r1', text: '', attachment: { name: '../huong-dan.txt', mime: 'text/plain', base64: Buffer.from('Huong dan').toString('base64') } };
    await expect(request('replyRequest', payload, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    const result = await request('replyRequest', payload);
    expect(result.attachment.name).not.toContain('/');
    await request('replyRequest', payload);
    expect(mockFiles.size).toBe(1);
    expect(mockDocs.get('examMonitoring/exam1/requests/q1').replies).toHaveLength(1);
    expect((await request('attachment', { requestId: 'q1', replyId: 'r1' }, 'student')).base64).toBe(payload.attachment.base64);
    mockDocs.set('classes/class1', { studentIds: ['student', 'other'], teacherIds: ['teacher'] });
    mockDocs.set('users/other', { ...studentProfile });
    await expect(request('attachment', { requestId: 'q1', replyId: 'r1' }, 'other')).rejects.toHaveProperty('code', 'permission-denied');
    mockDocs.get('examMonitoring/exam1/requests/q1').status = 'resolved';
    expect((await request('attachment', { requestId: 'q1', replyId: 'r1' })).mime).toBe('text/plain');
    await expect(request('replyRequest', { ...payload, replyId: 'r2' })).rejects.toHaveProperty('code', 'failed-precondition');
});
test('rejects executable attachment types, mismatched image signature, empty or oversized bytes', () => {
    const { parseAttachment } = require('./attachments');
    for (const attachment of [
        { mime: 'text/html', base64: Buffer.from('<script>alert(1)</script>').toString('base64') },
        { mime: 'image/png', base64: Buffer.from('not png').toString('base64') },
        { mime: 'text/plain', base64: '' },
        { mime: 'text/plain', base64: Buffer.alloc(2 * 1024 * 1024 + 1, 65).toString('base64') },
    ]) expect(() => parseAttachment(attachment)).toThrow();
});

test('inbox presence is student-scoped; teacher desk retains closed support history', async () => {
    mockDocs.set('examMonitoring/exam1/presence/mine', { studentId: 'student', requestedAt: 1 });
    mockDocs.set('examMonitoring/exam1/presence/other', { studentId: 'other', requestedAt: 2 });
    mockDocs.set('examMonitoring/exam1/requests/closed', { studentId: 'student', status: 'resolved', replies: [{ id: 'r1', text: 'Đã xử lý' }] });
    const inbox = await request('inbox', {}, 'student');
    expect(inbox.presence.map(p => p.id)).toEqual(['mine']);
    const desk = await request('desk');
    expect(desk.requests[0].status).toBe('resolved');
    expect(desk.presence).toHaveLength(2);
});

test('manual bookmarks keep their note, image and review on retry without changing violation counters', async () => {
    const payload = { eventId: 'bookmark1', studentId: 'student', type: 'MANUAL', count: 1, note: 'Xem câu 3', image: Buffer.from([255,216,255,217]).toString('base64') };
    const saved = await request('saveEvent', payload);
    expect(saved.note).toBe('Xem câu 3'); expect(saved.review).toBe('check');
    await request('review', { eventId: payload.eventId, review: 'reviewed', note: 'Đã xem', expectedVersion: 0 });
    const retry = await request('saveEvent', payload);
    expect(retry.note).toBe('Đã xem'); expect(mockFiles.size).toBe(1);
    expect(mockDocs.has('examResults/exam1_student')).toBe(false);
    await expect(request('saveEvent', payload, 'student')).rejects.toHaveProperty('code', 'permission-denied');
});
test('review reminders use server deadline, survive retries, and can only be managed by their owner', async () => {
    const payload = { operationId: 'remind1', target: 'student', minutes: 3 };
    await expect(request('scheduleReview', payload, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    const reminder = await request('scheduleReview', payload);
    expect(reminder.dueAt - reminder.createdAt).toBe(180000);
    expect(await request('scheduleReview', payload)).toEqual(reminder);
    await expect(request('scheduleReview', { ...payload, operationId: 'bad', minutes: 2 })).rejects.toHaveProperty('code', 'failed-precondition');
    mockDocs.set('users/admin', { role: 'admin' });
    await expect(request('finishReviewReminder', { operationId: 'remind1', status: 'done' }, 'admin')).rejects.toHaveProperty('code', 'permission-denied');
    await request('finishReviewReminder', { operationId: 'remind1', status: 'done' });
    await request('finishReviewReminder', { operationId: 'remind1', status: 'cancelled' });
    expect(mockDocs.get('examMonitoring/exam1/reminders/remind1').status).toBe('done');
    expect((await request('desk')).reminders).toHaveLength(1);
    expect((await request('desk', {}, 'admin')).reminders).toHaveLength(0);
});
test('read reshare stays pending for old peer, stale health or wrong source and completes only on verified new stream', async () => {
    const result = { status: 'in_progress', screenPeerId: 'old' };
    mockDocs.set('examResults/exam1_student', result);
    await request('operate', { kind: 'reshare', target: 'student', text: 'Chia sẻ lại', operationId: 'reshare1' });
    await request('ack', { messageId: 'reshare1_student' }, 'student');
    const sentAt = mockDocs.get('examMonitoring/exam1/messages/reshare1_student').sentAt;
    const health = { state: 'receiving', peerId: 'old', monitorPeerId: 'monitor', updatedAt: Date.now() };
    mockDocs.set('examMonitoring/exam1/health/student', health);
    result.screenSource = { source: 'monitor', updatedAt: sentAt };
    expect((await request('desk')).messages[0].completedAt).toBeUndefined();
    result.screenPeerId = 'new'; health.peerId = 'new'; health.updatedAt = Date.now() - 30000;
    expect((await request('desk')).messages[0].completedAt).toBeUndefined();
    health.updatedAt = Date.now(); result.screenSource.source = 'window';
    expect((await request('desk')).messages[0].completedAt).toBeUndefined();
    result.screenSource.source = 'monitor';
    const done = (await request('desk')).messages[0];
    expect(done.completedAt).toEqual(expect.any(Number)); expect(done.completionEvidence).toBe('new-monitor-stream');
    health.state = 'disconnected';
    expect((await request('desk')).messages[0].completedAt).toBe(done.completedAt);
});
test('read submit requires submitted status, and submission obsoletes pending reshare', async () => {
    const result = { status: 'in_progress', screenPeerId: 'old' };
    mockDocs.set('examResults/exam1_student', result);
    for (const kind of ['submit', 'reshare']) {
        await request('operate', { kind, target: 'student', text: 'Yêu cầu', operationId: kind });
        await request('ack', { messageId: `${kind}_student` }, 'student');
    }
    expect((await request('desk')).messages.every(m => !m.completedAt)).toBe(true);
    result.status = 'graded';
    const messages = (await request('desk')).messages;
    expect(messages.find(m => m.kind === 'submit').completionEvidence).toBe('submitted');
    expect(messages.find(m => m.kind === 'reshare').obsoleteAt).toEqual(expect.any(Number));
    expect(messages.find(m => m.kind === 'reshare').completedAt).toBeUndefined();
});

test('support pause blocks new normal requests, retains old ones, accepts urgent and resumes safely', async () => {
    mockDocs.set('examResults/exam1_student', { status: 'in_progress' });
    await request('requestHelp', { requestId: 'oldhelp', kind: 'help', text: 'Cần giúp' }, 'student');
    await expect(request('setSupportPaused', { operationId: 'pause', paused: true }, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    await request('setSupportPaused', { operationId: 'pause', paused: true });
    expect((await request('inbox', {}, 'student')).supportPaused).toBe(true);
    expect((await request('desk')).supportPaused).toBe(true);
    await expect(request('requestHelp', { requestId: 'leave', kind: 'leave', text: 'Xin phép', minutes: 1 }, 'student')).rejects.toHaveProperty('code', 'failed-precondition');
    expect((await request('requestHelp', { requestId: 'oldhelp', kind: 'help', text: 'Cần giúp' }, 'student')).id).toBe('oldhelp');
    await request('replyRequest', { requestId: 'oldhelp', replyId: 'reply', text: 'Thông tin bổ sung' }, 'student');
    await request('requestHelp', { requestId: 'urgent', kind: 'urgent', text: 'Không lưu được bài' }, 'student');
    await expect(request('requestHelp', { requestId: 'urgent2', kind: 'urgent', text: 'Lặp lại' }, 'student')).rejects.toHaveProperty('code', 'failed-precondition');
    await request('resolveRequest', { requestId: 'urgent', status: 'resolved' });
    expect(mockDocs.get('examMonitoring/exam1/requests/urgent').status).toBe('resolved');
    await request('setSupportPaused', { operationId: 'resume', paused: false });
    await request('setSupportPaused', { operationId: 'pause', paused: true });
    expect((await request('inbox', {}, 'student')).supportPaused).toBe(false);
    await request('requestHelp', { requestId: 'leave', kind: 'leave', text: 'Xin phép', minutes: 1 }, 'student');
});
test('countdown shares one server deadline, retries do not reset it or modify exam time/answers', async () => {
    const attempt = { status: 'in_progress', startedAt: 'unchanged', answers: { a: 1 } };
    mockDocs.set('examResults/exam1_student', attempt);
    const payload = { operationId: 'count', kind: 'countdown', target: 'student', minutes: 5, text: 'Kiểm tra bài' };
    const first = await request('operate', payload);
    expect(first.target).toBe('all'); expect(first.endsAt - first.createdAt).toBe(300000);
    expect((await request('operate', payload)).endsAt).toBe(first.endsAt);
    expect(mockDocs.get('examMonitoring/exam1/messages/count_student').endsAt).toBe(first.endsAt);
    expect(mockDocs.get('examResults/exam1_student')).toEqual(attempt);
    expect(mockDocs.has('examMonitoring/exam1/controls/student')).toBe(false);
    await expect(request('operate', { ...payload, operationId: 'bad', minutes: 0 })).rejects.toHaveProperty('code', 'invalid-argument');
});
test('selected group applies only to chosen active students, deduplicates, validates membership and retries atomically', async () => {
    mockDocs.set('classes/class1', { teacherIds: ['teacher'], studentIds: ['student','submitted','unchosen'] });
    mockDocs.set('examResults/exam1_student', { status: 'in_progress' });
    mockDocs.set('examResults/exam1_submitted', { status: 'completed' });
    mockDocs.set('examResults/exam1_unchosen', { status: 'in_progress' });
    const payload = { kind: 'extend', target: 'selected', targets: ['student','submitted','student'], operationId: 'group', minutes: 5, text: 'Bù giờ' };
    const result = await request('operate', payload);
    expect(result.applied).toEqual(['student']); expect(result.skipped).toEqual(['submitted']);
    await request('operate', payload);
    expect(mockDocs.get('examMonitoring/exam1/controls/student').extraTimeSeconds).toBe(300);
    expect(mockDocs.has('examMonitoring/exam1/controls/unchosen')).toBe(false);
    for (const targets of [[], ['outsider'], 'all']) await expect(request('operate', { ...payload, targets, operationId: 'bad' })).rejects.toHaveProperty('code', 'invalid-argument');
    await expect(request('operate', { ...payload, kind: 'question', operationId: 'badkind' })).rejects.toHaveProperty('code', 'invalid-argument');
    await expect(request('operate', payload, 'student')).rejects.toHaveProperty('code', 'permission-denied');
});

test('advanced configuration validates thresholds and changes recording revision only when needed',async()=>{
    const {defaults}=require('./advanced');
    await expect(request('configureAdvanced',{config:{...defaults,tabCount:0},operationId:'bad'})).rejects.toHaveProperty('code','failed-precondition');
    await expect(request('configureAdvanced',{config:defaults,operationId:'student'},'student')).rejects.toHaveProperty('code','permission-denied');
    const first=await request('configureAdvanced',{config:{...defaults,recording:true},operationId:'a1'});
    const second=await request('configureAdvanced',{config:{...defaults,recording:true,enabled:true},operationId:'a2'});
    expect(second.revision).toBe(first.revision);
    const third=await request('configureAdvanced',{config:{...defaults,recording:true,preSeconds:60},operationId:'a3'});
    expect(third.revision).not.toBe(first.revision);
});
test('video upload requires consent for current revision and peer; revoke prevents new clips',async()=>{
    const {defaults}=require('./advanced');
    await request('configureAdvanced',{config:{...defaults,recording:true},operationId:'config'});
    mockDocs.set('examResults/exam1_student',{status:'in_progress',screenPeerId:'peer1',screenSource:{source:'monitor'}});
    const bytes=Buffer.from([0x1a,0x45,0xdf,0xa3,1,2,3]);
    const payload={studentId:'student',clipId:'part1',groupId:'group1',mime:'video/webm',base64:bytes.toString('base64'),from:Date.now(),to:Date.now()+5000,revision:'config',peerId:'peer1',monitorPeerId:'monitor'};
    await expect(request('saveClipPart',payload)).rejects.toHaveProperty('code','failed-precondition');
    const consent=await request('recordingConsent',{accepted:true,revision:'config'},'student');
    payload.from=consent.time;payload.to=consent.time+5000;
    const saved=await request('saveClipPart',payload);
    expect(saved.sha256).toHaveLength(64);expect(mockFiles.size).toBe(1);
    expect((await request('clipData',{clipId:'part1'})).base64).toBe(payload.base64);
    await expect(request('clipData',{clipId:'part1'},'student')).rejects.toHaveProperty('code','permission-denied');
    await request('recordingConsent',{accepted:false,revision:'config'},'student');
    await expect(request('saveClipPart',{...payload,clipId:'part2'})).rejects.toHaveProperty('code','failed-precondition');
    expect((await request('saveClipPart',payload)).id).toBe('part1');
});
test('new share peer must re-consent and stale monitor cannot submit observations',async()=>{
    const {defaults}=require('./advanced');
    await request('configureAdvanced',{config:{...defaults,recording:true},operationId:'cfg'});
    mockDocs.set('examResults/exam1_student',{status:'in_progress',screenPeerId:'old'});
    await request('recordingConsent',{accepted:true,revision:'cfg'},'student');
    mockDocs.set('examResults/exam1_student',{status:'in_progress',screenPeerId:'new'});
    expect((await request('inbox',{},'student')).recordingConsent).toBeNull();
    await expect(request('advancedObserve',{studentId:'student',observationId:'o1',kind:'answer',monitorPeerId:'old',details:'Changed'})).rejects.toHaveProperty('code','failed-precondition');
    await request('advancedObserve',{studentId:'student',observationId:'o1',kind:'answer',monitorPeerId:'monitor',details:'mcAnswers[1]'});
    await request('advancedObserve',{studentId:'student',observationId:'o1',kind:'answer',monitorPeerId:'monitor',details:'duplicate'});
    expect(mockDocs.get('examMonitoring/exam1/observations/o1').details).toBe('mcAnswers[1]');
});
test('timeline combines read receipts and observations, cases snapshot only verified references',async()=>{
    await request('send',{studentId:'student',messageId:'msg',text:'Nhắc'});
    await request('ack',{messageId:'msg'},'student');
    await request('advancedObserve',{studentId:'student',observationId:'o',kind:'content',monitorPeerId:'monitor',details:'Nội dung ít thay đổi'});
    const timeline=await request('advancedTimeline');
    expect(timeline.items.map(e=>e.category)).toEqual(expect.arrayContaining(['messages','receipt','observations']));
    const saved=await request('saveCase',{caseId:'case1',title:'Kiểm tra',note:'Không kết luận',refs:['messages/msg','observations/o']});
    mockDocs.get('examMonitoring/exam1/messages/msg').text='later';
    expect(saved.items.find(e=>e.ref==='messages/msg').text).toBe('Nhắc');
    expect((await request('listCases')).cases).toHaveLength(1);
    await expect(request('saveCase',{caseId:'x',title:'Bad',refs:['../secret']})).rejects.toHaveProperty('code','failed-precondition');
    await expect(request('advancedTimeline',{},'student')).rejects.toHaveProperty('code','permission-denied');
});

test('submission approval freezes a private snapshot, is idempotent, and requires the assigned teacher', async () => {
    mockDocs.set('exams/exam1', {classId:'class1',teacherId:'teacher',requireSubmissionApproval:true,essayQuestions:[{}]});
    mockDocs.set('examResults/exam1_student', {status:'in_progress'});
    expect(await request('requestSubmission', {answers:{essayAnswers:['First']}}, 'student')).toEqual({status:'pending'});
    const pending = mockDocs.get('examMonitoring/exam1/submissionRequests/student');
    expect(mockDocs.get('examResults/exam1_student').status).toBe('in_progress');
    await request('requestSubmission',{answers:{essayAnswers:['Changed']}},'student');
    expect(mockDocs.get('examMonitoring/exam1/submissionRequests/student').answers.essayAnswers).toEqual(['First']);
    await expect(request('approveSubmission',{studentId:'student',requestId:pending.requestId},'student')).rejects.toHaveProperty('code','permission-denied');
    await expect(request('approveSubmission',{studentId:'student',requestId:pending.requestId},'stranger')).rejects.toHaveProperty('code','permission-denied');
    await expect(request('approveSubmission',{studentId:'student',requestId:'stale'})).rejects.toHaveProperty('code','failed-precondition');
    mockDocs.get('examResults/exam1_student').answers = {essayAnswers:['Modified public copy']};
    await request('approveSubmission',{studentId:'student',requestId:pending.requestId});
    const completed = mockDocs.get('examResults/exam1_student');
    expect(completed.status).toBe('completed'); expect(completed.answers.essayAnswers).toEqual(['First']);
    expect(completed.submissionApprovedBy).toBe('teacher');
    expect(await request('approveSubmission',{studentId:'student',requestId:pending.requestId})).toEqual({status:'completed'});
});
test('normal submission completes immediately; timeout with approval stays pending', async () => {
    mockDocs.set('examResults/exam1_student', {status:'in_progress'});
    expect(await request('requestSubmission',{answers:{}},'student')).toEqual({status:'completed'});
    mockDocs.set('exams/exam1', {classId:'class1',teacherId:'teacher',requireSubmissionApproval:true});
    mockDocs.set('examResults/exam1_student', {status:'in_progress'});
    expect(await request('requestSubmission',{answers:{},reason:'timeout'},'student')).toEqual({status:'pending'});
    expect(mockDocs.get('examMonitoring/exam1/submissionRequests/student').reason).toBe('timeout');
});
test.each([false, true])('accepts answers from a started attempt after admissions end, approval %s', async approval => {
    mockDocs.set('exams/exam1', {
        classId: 'class1', teacherId: 'teacher', closesAt: new Date(Date.now() - 30000),
        requireSubmissionApproval: approval, essayQuestions: [{}],
    });
    mockDocs.set('examResults/exam1_student', {
        status: 'in_progress', startedAt: new Date(Date.now() - 60000).toISOString(),
        answers: { essayAnswers: ['Bản cũ'] },
    });
    const response = await request('requestSubmission', { answers: { essayAnswers: ['Bản hoàn thành'] } }, 'student');
    expect(response.status).toBe(approval ? 'pending' : 'completed');
    expect(mockDocs.get('examResults/exam1_student').answers.essayAnswers).toEqual(['Bản hoàn thành']);
});

test('teacher can finalize the last saved answers after time runs out without a connected student', async () => {
    const savedAt = Date.now() - 30000;
    const resultPath = 'examResults/exam1_student';
    mockDocs.set('exams/exam1', {
        classId: 'class1', teacherId: 'teacher', durationMinutes: 1, requireSubmissionApproval: true,
        examFormat: 'hkico', hkico_correctPoint: 3, mcQuestions: [{ correctAnswer: 'B' }],
    });
    mockDocs.set(resultPath, {
        status: 'in_progress', startedAt: new Date(Date.now() - 90000).toISOString(),
        answersSavedAt: savedAt, answers: { mcAnswers: ['B'] },
    });
    const approve = { studentId: 'student', answersSavedAt: savedAt };
    await expect(request('approveSavedSubmission', approve, 'student')).rejects.toHaveProperty('code', 'permission-denied');
    await expect(request('approveSavedSubmission', approve, 'stranger')).rejects.toHaveProperty('code', 'permission-denied');

    const controlsPath = 'examMonitoring/exam1/controls/student';
    mockDocs.set(controlsPath, { extraTimeSeconds: 60 });
    await expect(request('approveSavedSubmission', approve)).rejects.toHaveProperty('code', 'failed-precondition');
    mockDocs.delete(controlsPath);
    await expect(request('approveSavedSubmission', { ...approve, answersSavedAt: savedAt - 1 })).rejects.toHaveProperty('code', 'failed-precondition');

    const result = mockDocs.get(resultPath);
    result.answers.mcAnswers = [null];
    await expect(request('approveSavedSubmission', approve)).rejects.toHaveProperty('code', 'failed-precondition');
    result.answers.mcAnswers = ['B'];
    mockDocs.set('examMonitoring/exam1/submissionRequests/student', { state: 'pending' });
    await expect(request('approveSavedSubmission', approve)).rejects.toHaveProperty('code', 'failed-precondition');
    mockDocs.delete('examMonitoring/exam1/submissionRequests/student');

    expect(await request('approveSavedSubmission', approve)).toEqual({ status: 'completed' });
    expect(mockDocs.get(resultPath)).toMatchObject({
        status: 'completed', submissionState: 'approved', submissionApprovalSource: 'autosave',
        submissionApprovedBy: 'teacher', answersSavedAt: savedAt, score: 3, answers: { mcAnswers: ['B'] },
    });
    expect(await request('approveSavedSubmission', approve)).toEqual({ status: 'completed' });
    expect(mockDocs.get(resultPath).answers.mcAnswers).toEqual(['B']);
});
