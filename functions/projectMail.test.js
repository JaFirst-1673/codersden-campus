const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const { resolveProjectRecipients } = require('./projectMail');
const { deliveryRef } = require('./educationMailHistory');

const classroom = { studentIds: ['leader', 'member', 'other'] };
const project = {
  title: 'Đồ án Web', type: 'GROUP', deadline: '2026-12-01T10:00:00Z',
  groups: [{ name: 'Nhóm 1', leaderId: 'leader', memberIds: ['member', 'leader'] }],
  requiresWeeklyProgress: true, weeklyProgressCount: 2,
};
const profiles = new Map([
  ['leader', { displayName: 'An', personalEmail: 'an@example.com' }],
  ['member', { displayName: 'Bình', personalEmail: 'binh@example.com' }],
  ['other', { displayName: 'Chi', personalEmail: 'chi@example.com' }],
]);
const before = Date.parse('2026-12-01T09:59:00Z');
const after = Date.parse('2026-12-01T10:01:00Z');
const resolve = (kind, extra = {}) => resolveProjectRecipients({ kind, project, classroom, profiles, now: before, ...extra });
const group = rows => rows.find(row => row.name === 'Nhóm 1');

test('resolves separate recipients for group mail', () => {
  const rows = resolve('projectBrief');
  assert.equal(rows.filter(row => !row.reason).length, 1);
  assert.equal(group(rows).email, 'an@example.com');
  assert.deepEqual(group(rows).additionalRecipients, ['binh@example.com']);
  assert.match(group(rows).recipientsLine, /Gửi riêng · An, Bình/);
  assert.match(rows.find(row => row.id === 'other').reason, /chưa được phân nhóm/);
  const missing = new Map(profiles);
  missing.set('member', { displayName: 'Bình' });
  assert.match(group(resolve('projectBrief', { profiles: missing })).reason, /Thiếu email.*Bình/);
  assert.notEqual(group(resolve('projectBrief', { project: { ...project, description: 'Đề mới' } })).version, group(rows).version);
});

test('declines mismatched or unpublished group results and accepts zero as a published score', () => {
  const result = { memberIds: ['leader', 'member'], teacherScoreTotal: 0, isPublished: true, teacherFeedback: 'Điểm nhóm' };
  assert.match(group(resolve('projectGrade', { submissions: [{ ...result, isPublished: false }] })).reason, /Chưa có điểm/);
  assert.match(group(resolve('projectGrade', { submissions: [{ ...result, memberIds: ['leader', 'other'] }] })).reason, /Chưa có điểm/);
  const row = group(resolve('projectGrade', { submissions: [result] }));
  assert.equal(row.reason, '');
  assert.ok(row.sections.some(section => section.rows.some(([, value]) => value === '0 / 10 điểm')));
});

test('uses the final deadline for overdue work and counts only distinct submitted progress weeks', () => {
  const submission = { memberIds: ['leader', 'member'] };
  const week1 = { ownerId: 'leader', weekNumber: 1, submittedAt: '2026-11-30' };
  assert.match(group(resolve('projectOverdue')).reason, /Chưa quá hạn/);
  assert.equal(group(resolve('projectOverdue', { now: after })).reason, '');
  const incomplete = group(resolve('projectOverdue', { now: after, submissions: [submission], reports: [week1, week1] }));
  assert.equal(incomplete.reason, '');
  assert.ok(incomplete.sections.some(section => section.rows.some(([, value]) => value === '1/2 tuần')));
  assert.match(group(resolve('projectOverdue', { now: after, submissions: [submission],
    reports: [week1, { ...week1, weekNumber: 2 }] })).reason, /Đã hoàn thành/);
  assert.match(group(resolve('projectReminder', { submissions: [submission] })).reason, /Đã nộp/);
});

test('sends personal projects to each student separately', () => {
  const rows = resolve('projectBrief', { project: { ...project, type: 'INDIVIDUAL' } });
  assert.equal(rows.length, 3);
  assert.ok(rows.every(row => !row.reason && row.additionalRecipients.length === 0 && !row.isGroup));
});

test('the education mail callable sends a private delivery list to the chosen group', async () => {
  const file = join(__dirname, 'educationMail.js');
  const actual = createRequire(file);
  const data = new Map([
    ['capstone_projects/project', { ...project, classId: 'class', hocPhan: 2 }],
    ['assignments/task', { title: 'Bài tập', classId: 'class', totalPoints: 20 }],
    ['submissions/task-leader', { assignmentId: 'task', userId: 'leader', status: 'graded', gradedAt: before, grade: 10 }],
    ['submissions/task-member', { assignmentId: 'task', studentId: 'member', status: 'graded', gradedAt: before, grade: 10.01 }],
    ['exams/test', { title: 'Bài thi', classId: 'class', totalPoints: 10 }],
    ['examResults/test-leader', { examId: 'test', studentId: 'leader', status: 'graded', isPublished: true, score: 4 }],
    ['classes/class', { ...classroom, teacherId: 'teacher' }],
    ...[...profiles].map(([id, profile]) => [`users/${id}`, profile]),
  ]);
  const doc = (collection, id) => {
    const key = `${collection}/${id}`;
    const ref = { id, get: async () => ({ id, ref, data: () => data.get(key) }),
      create: async value => {
        if (data.has(key)) throw Object.assign(new Error('Document already exists'), { code: 6 });
        data.set(key, value);
      },
      update: async value => data.set(key, { ...data.get(key), ...value }) };
    return ref;
  };
  const db = {
    collection: collection => ({
      doc: id => doc(collection, id),
      where: (field, _operator, value) => ({ get: async () => ({
        docs: await Promise.all([...data].filter(([path, row]) => path.startsWith(`${collection}/`) && row[field] === value)
          .map(([path]) => doc(collection, path.slice(collection.length + 1)).get())),
      }) }),
    }),
    getAll: (...refs) => Promise.all(refs.filter(ref => ref.get).map(ref => ref.get())),
    runTransaction: run => run({ get: ref => ref.get(), set: (ref, value) => ref.update(value),
      create: (ref, value) => ref.create(value), update: (ref, value) => ref.update(value) }),
  };
  data.set('users/member', { ...data.get('users/member'), personalEmail: '' });
  data.set('studentPersonalProfiles/member', { contactEmail: 'binh@example.com' });
  data.set('studentPersonalProfiles/leader', { contactEmail: 'unused@example.com' });
  const sent = [];
  let nextDelivery = { success: true };
  const mocks = {
    './access': { requireAccount: async () => ({ db, uid: 'teacher', user: { role: 'teacher' } }) },
    './emailHelpers': { verifyEmailTransport: async () => ({ success: true }),
      sendEmail: async mail => { sent.push(mail); return nextDelivery; } },
    './secrets': { gmailUser: 'TEST_USER', gmailAppPassword: 'TEST_PASSWORD' },
  };
  const exports = {};
  runInNewContext(readFileSync(file, 'utf8'), { exports, URLSearchParams, require: id => mocks[id] || actual(id) });
  const request = (action, payload = {}) => exports.educationMail.run({
    data: { kind: 'projectBrief', resourceId: 'project', action, ...payload },
  });
  const preview = await request('preview');
  const id = group(preview.recipients).id;
  const rendered = await request('preview', { previewStudentId: id });
  assert.match(rendered.html, /classId=class&amp;hocPhan=2&amp;projectId=project&amp;view=brief/);
  assert.equal(sent.length, 0);
  const selection = { studentIds: [id], requestId: 'group-message' };
  assert.equal((await request('send', selection)).sent, 1);
  await request('send', selection);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'an@example.com');
  assert.deepEqual(sent[0].additionalRecipients, ['binh@example.com']);
  assert.match(sent[0].subject, /^\[Coder's Den\] Giao đề đồ án · Đồ án Web$/);

  const warnings = () => [...data.values()].filter(row => row.caseType === 'academic_warning');
  const reminder = { ...selection, kind: 'projectReminder', requestId: 'group-reminder' };
  const previewReminder = await request('preview', { kind: 'projectReminder', previewStudentId: id });
  assert.match(previewReminder.subject, /Nhắc nộp đồ án/);
  assert.equal(warnings().length, 0);
  nextDelivery = { success: true, partial: true, accepted: ['AN@example.com'] };
  assert.equal((await request('send', reminder)).warningsCreated, 1);
  assert.deepEqual(warnings().map(row => row.studentId), ['leader']);
  assert.deepEqual(sent.at(-1).additionalRecipients, ['binh@example.com']);

  nextDelivery = { success: true };
  data.set('capstone_projects/project', { ...project, classId: 'class', hocPhan: 2, deadline: '2020-01-01' });
  const overdue = await request('send', { ...reminder, kind: 'projectOverdue', requestId: 'group-overdue' });
  assert.equal(overdue.sent, 1);
  assert.equal(overdue.warningsCreated, 1);
  assert.match(sent.at(-1).subject, /Cảnh báo lần 2 · Đồ án Web/);
  assert.deepEqual(warnings().map(row => row.studentId).sort(), ['leader', 'member']);

  const grade = await request('send', { kind: 'assignmentGrade', resourceId: 'task', studentIds: ['leader', 'member'], requestId: 'task-grades' });
  assert.equal(grade.sent, 2);
  assert.equal(grade.warningsCreated, 1);
  assert.equal(warnings().find(row => row.source.kind === 'lowAssignmentScore').caseData.score, '10 / 20 điểm');

  const examGrade = await request('send', { kind: 'examGrade', resourceId: 'test', studentIds: ['leader'], requestId: 'exam-grade' });
  assert.equal(examGrade.warningsCreated, 1);
  assert.equal(warnings().find(row => row.source.kind === 'lowExamScore').caseData.score, '4 / 10 điểm');

  for (const [kind, resourceId, title, submissionPath, submitted] of [
    ['assignment', 'task', 'Bài tập', 'submissions/task-other', { assignmentId: 'task', userId: 'other', status: 'submitted' }],
    ['exam', 'test', 'Bài thi', 'examResults/test-other', { examId: 'test', studentId: 'other', status: 'in_progress', submissionState: 'pending' }],
  ]) {
    const recipient = { kind, resourceId, studentIds: ['other'] };
    const previewNumber = async () => (await request('preview', recipient)).recipients.find(student => student.id === 'other').nextReminderNumber;
    const history = deliveryRef(db, kind, resourceId, 'other');
    await history.create({ version: 'old-version', sentAt: before });
    assert.equal(await previewNumber(), 2);
    const preview = await request('preview', { ...recipient, previewStudentId: 'other' });
    assert.ok(preview.subject.endsWith(`Cảnh báo lần 2 · ${title}`));

    const second = { ...recipient, requestId: 'second', reminderNumbers: { other: 2 } };
    nextDelivery = { success: false, failure: 'temporary' };
    assert.equal((await request('send', { ...second, requestId: 'failed' })).failed[0], 'Chi');
    assert.equal(await previewNumber(), 2);

    nextDelivery = { success: true };
    const beforeSend = sent.length;
    assert.equal((await request('send', second)).sent, 1);
    assert.equal((await request('send', second)).sent, 1);
    const stale = await request('send', { ...second, requestId: 'stale' });
    assert.equal(stale.skipped, 1);
    assert.equal(stale.remindersChanged, 1);
    assert.equal(sent.length, beforeSend + 1);
    assert.equal(sent.at(-1).subject, preview.subject);
    assert.ok(sent.at(-1).text.includes(`Giáo viên đã gửi email nhắc bạn về “${title}”`));
    assert.match(warnings().find(row => row.source.kind === kind && row.studentId === 'other').progressLogs[0].note, /email cảnh báo lần 2/);
    assert.equal(await previewNumber(), 3);

    data.set(submissionPath, submitted);
    const submittedResult = await request('send', { ...recipient, requestId: 'submitted', reminderNumbers: { other: 3 } });
    assert.equal(submittedResult.sent, 0);
    assert.equal(submittedResult.skipped, 1);
    assert.equal(sent.length, beforeSend + 1);
  }
});
