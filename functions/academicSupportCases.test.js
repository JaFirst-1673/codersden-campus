const assert = require('node:assert/strict');
const { test } = require('node:test');
const { finishDelivery } = require('./educationMailHistory');
const { recordAcademicWarning } = require('./academicSupportCases');
const { syncExamSupportWarning } = require('./examSupportWarnings');
const { syncAttendanceWarnings } = require('./attendanceSupportWarnings');
const { requiresSupportResponse, saveSupportResponse } = require('./supportResponse');

function memoryDb() {
  const documents = new Map();
  const ref = path => ({ path });
  let queue = Promise.resolve();
  const db = {
    collection: name => ({
      doc: id => ref(`${name}/${id}`),
      where: (field, _operator, value) => ({ collection: name, field, value }),
    }),
    runTransaction(operation) {
      const result = queue.then(() => operation({
        get: async ({ path, collection, field, value }) => path ? { data: () => documents.get(path) }
          : { docs: [...documents].filter(([key, data]) => key.startsWith(`${collection}/`) && data[field] === value)
            .map(([, data]) => ({ data: () => data })) },
        create: ({ path }, value) => {
          assert.ok(!documents.has(path));
          documents.set(path, value);
        },
        update: ({ path }, value) => {
          const previous = documents.get(path);
          const next = { ...previous, ...value };
          if (value.progressLogs?.elements) next.progressLogs = [...(previous.progressLogs || []), ...value.progressLogs.elements];
          documents.set(path, next);
        },
      }));
      queue = result.catch(() => {});
      return result;
    },
  };
  return { db, ref, documents, warnings: () => [...documents].filter(([path]) => path.startsWith('risk_cases/')).map(([, value]) => value) };
}

test('records only sent reminders and keeps one warning per learner and assignment or exam', async () => {
  const { db, ref, documents, warnings } = memoryDb();
  const student = { id: 'learner', name: 'An', delivery: ref('sent/1'), version: 'one' };
  const payload = { kind: 'assignment', resourceId: 'work', resource: { title: 'Bài 1', classId: 'class', hocPhan: 2 },
    classroom: { className: 'Lớp A' }, student, actorId: 'teacher', actorName: 'Lan' };
  const send = async (request, success, data = payload) => {
    documents.set(student.delivery.path, { pendingRequest: request });
    return finishDelivery(db, student, request, success, (transaction, at) =>
      recordAcademicWarning(transaction, db, { ...data, at }));
  };
  await send('failed', false);
  assert.equal(warnings().length, 0);
  assert.equal(await send('one', true), true);
  assert.ok(documents.get(student.delivery.path).sentAt);
  const [[casePath]] = [...documents].filter(([path]) => path.startsWith('risk_cases/'));
  documents.set(casePath, { ...documents.get(casePath), status: 'done', responsibleId: 'coordinator' });
  assert.equal(await send('two', true), false);
  assert.equal(warnings().length, 1);
  assert.equal(warnings()[0].status, 'done');
  assert.equal(warnings()[0].responsibleId, 'coordinator');
  assert.equal(warnings()[0].caseData.topic, 'Chưa nộp bài tập');
  await send('three', true, { ...payload, kind: 'exam' });
  await send('four', true, { ...payload, student: { ...student, id: 'another' } });
  assert.equal(warnings().length, 3);
});

test('attendance counts only completed unexcused absences in the same class and module', async () => {
  const { db, documents, warnings } = memoryDb();
  const lesson = { classId: 'class', hocPhan: 3, status: 'completed', studentAttendance: { learner: 'absent' } };
  const present = { ...lesson, studentAttendance: { learner: 'present' } };
  documents.set('classes/class', { className: 'Lớp A' });
  documents.set('users/learner', { displayName: 'An' });
  documents.set('lessons/1', lesson);
  documents.set('lessons/2', { ...lesson, hocPhan: '3' });
  documents.set('lessons/other-module', { ...lesson, hocPhan: 4 });
  documents.set('lessons/other-class', { ...lesson, classId: 'other' });
  documents.set('lessons/4', { ...lesson, status: 'planned' });
  documents.set('lessons/5', { ...lesson, studentAttendance: { learner: 'with_permission' } });
  const at = new Date();
  await syncAttendanceWarnings(db, undefined, lesson, at);
  assert.equal(warnings().length, 0);
  documents.set('lessons/3', lesson);
  await syncAttendanceWarnings(db, present, lesson, at);
  await syncAttendanceWarnings(db, present, lesson, at);
  assert.equal(warnings().length, 1);
  assert.equal(warnings()[0].caseData.absenceCount, '3 buổi');
  assert.equal(requiresSupportResponse(warnings()[0]), true);
  documents.set('lessons/3', present);
  await syncAttendanceWarnings(db, lesson, present, at);
  assert.equal(warnings().length, 1);
  assert.equal(warnings()[0].caseData.absenceCount, '2 buổi');
  assert.equal(requiresSupportResponse(warnings()[0]), false);
});

test('a student must submit 26 words on their own case to unlock it; a parent reply does not unlock it', async () => {
  const { db, documents } = memoryDb();
  const path = 'risk_cases/case';
  documents.set(path, { studentId: 'learner', caseType: 'academic_warning', status: 'new_request' });
  const reply = (uid, user, count) => saveSupportResponse(db, uid, user, {
    caseId: 'case', responseId: 'reply', response: 'xem '.repeat(count),
  });
  await assert.rejects(reply('learner', { role: 'student' }, 25), { code: 'invalid-argument' });
  await assert.rejects(reply('other', { role: 'student' }, 26), { code: 'permission-denied' });
  await reply('parent', { role: 'parent', studentId: 'learner' }, 26);
  assert.equal(requiresSupportResponse(documents.get(path)), true);
  await reply('learner', { role: 'student' }, 26);
  assert.equal(requiresSupportResponse(documents.get(path)), false);
  await reply('learner', { role: 'student' }, 26);
  assert.equal(documents.get(path).progressLogs.length, 2);
  assert.equal(requiresSupportResponse({ ...documents.get(path), studentRespondedAt: null, status: 'done' }), false);
});

test('warns at or below half of the exam maximum and clears the response requirement only above half', async () => {
  const { db, ref, documents, warnings } = memoryDb();
  const resultPath = 'examResults/result1';
  documents.set('exams/test', { classId: 'class', title: 'Bài thi 1', totalPoints: 20 });
  documents.set('classes/class', { className: 'Lớp A', teacherId: 'teacher', studentIds: ['learner'] });
  documents.set('users/teacher', { displayName: 'Lan' });
  documents.set('users/learner', { displayName: 'An' });
  const result = { examId: 'test', studentId: 'learner', status: 'graded', score: 9, isPublished: true };
  const event = (before, after) => ({
    time: '2026-11-30T07:00:00Z',
    data: { before: { data: () => before }, after: { data: () => after, ref: ref(resultPath) } },
  });
  const send = async (after, before) => {
    documents.set(resultPath, after);
    await syncExamSupportWarning(db, event(before, after));
  };
  await send({ ...result, isPublished: false });
  await send({ ...result, score: 10.01 });
  await send({ ...result, score: '' });
  await syncExamSupportWarning(db, event(undefined, result));
  assert.equal(warnings().length, 0);
  documents.set(resultPath, result);
  await Promise.all([
    syncExamSupportWarning(db, event(undefined, result)),
    syncExamSupportWarning(db, event(undefined, result)),
  ]);
  assert.equal(warnings().length, 1);
  assert.equal(warnings()[0].caseData.score, '9 / 20 điểm');
  assert.equal(warnings()[0].responsibleId, 'teacher');
  await send({ ...result, score: 0 }, result);
  assert.equal(warnings().length, 1);
  assert.equal(warnings()[0].caseData.score, '0 / 20 điểm');
  await send({ ...result, score: 10 }, { ...result, score: 0 });
  assert.equal(warnings()[0].caseData.score, '10 / 20 điểm');
  assert.equal(requiresSupportResponse(warnings()[0]), true);
  await send({ ...result, score: 10.01 }, { ...result, score: 10 });
  assert.equal(requiresSupportResponse(warnings()[0]), false);
});
