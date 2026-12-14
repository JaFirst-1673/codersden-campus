const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { studentPauseDate, isStudentOnLeave, isStudentEligible } = require('./studentPause');
const { syncStudentPauseWarnings } = require('./studentPauseWarnings');
const { requiresSupportResponse } = require('./supportResponse');

const leave = { date: '2026-12-01', hocPhan: 4, buoi: 3 };
const classroom = { studentStatuses: { student: { status: 'paused', leave } } };

test('keeps lessons before the selected date or same-day earlier session', () => {
  assert.equal(isStudentOnLeave(classroom, 'student', { date: '2026-11-30', hocPhan: 4, buoi: 2 }), false);
  assert.equal(isStudentOnLeave(classroom, 'student', { date: '2026-12-01', hocPhan: 4, buoi: 2 }), false);
  assert.equal(isStudentOnLeave(classroom, 'student', { date: '2026-12-01', hocPhan: 4, buoi: 3 }), true);
  assert.equal(isStudentOnLeave(classroom, 'student', { date: '2026-12-08' }), true);
  assert.equal(isStudentOnLeave(classroom, 'another', { date: '2026-12-08' }), false);
});

test('uses Vietnam date for assignment deadline and exam opening and keeps past leave after return', () => {
  assert.equal(studentPauseDate('2026-11-30T17:00:00Z'), '2026-12-01');
  assert.equal(isStudentEligible(classroom, 'student', { dueDate: '2026-11-30T17:00:00Z' }, 'assignment'), false);
  assert.equal(isStudentEligible(classroom, 'student', { opensAt: { toMillis: () => Date.parse('2026-11-30T16:59:59Z') } }, 'exam'), true);
  const resumed = { studentStatuses: { student: { status: 'active', leaveHistory: [{ ...leave, until: '2026-12-08' }] } } };
  assert.equal(isStudentEligible(resumed, 'student', { date: '2026-12-07' }), false);
  assert.equal(isStudentEligible(resumed, 'student', { date: '2026-12-08' }), true);
  assert.equal(isStudentEligible({ studentStatuses: { student: { status: 'paused' } } }, 'student', { date: '2026-12-08' }), false);
});

test('client and server use the same leave calculation', () => {
  const server = readFileSync(join(__dirname, 'studentPause.js'), 'utf8');
  const client = readFileSync(join(__dirname, '../src/utils/studentPause.js'), 'utf8');
  assert.equal(client, server.replace('module.exports = {', 'export {'));
});

test('exempts an existing warning for work during leave and preserves the warning before leave', async () => {
  const documents = new Map([
    ['classes/classA', classroom],
    ['assignments/new', { classId: 'classA', dueDate: '2026-12-01' }],
    ['assignments/old', { classId: 'classA', dueDate: '2026-11-29' }],
    ...['new', 'old'].map(id => [`risk_cases/${id}`, {
      caseType: 'academic_warning', classId: 'classA', studentId: 'student', requiresResponse: true,
      status: 'new_request', source: { kind: 'assignment', resourceId: id },
    }]),
  ]);
  const doc = (collection, id) => ({ id, path: `${collection}/${id}` });
  const db = {
    collection: name => ({ doc: id => doc(name, id),
      where: () => ({ get: async () => ({ docs: ['new', 'old'].map(id => {
        const ref = doc('risk_cases', id);
        return { ref, data: () => documents.get(ref.path) };
      }) }) }),
    }),
    runTransaction: run => run({
      get: async ref => ({ data: () => documents.get(ref.path) }),
      update: (ref, patch) => documents.set(ref.path, { ...documents.get(ref.path), ...patch }),
    }),
  };
  await syncStudentPauseWarnings(db, doc('classes', 'classA'), {}, classroom.studentStatuses);
  assert.equal(requiresSupportResponse(documents.get('risk_cases/new')), false);
  assert.equal(requiresSupportResponse(documents.get('risk_cases/old')), true);
});

test('class closure pauses attendance within the window and preserves lessons on either side', () => {
  const paused = { attendancePause: { from: '2026-12-02T03:00:00Z' } };
  const morning = { date: '2026-12-02', startTime: '09:00' };
  const afternoon = { date: '2026-12-02', startTime: '14:00' };
  assert.equal(isStudentOnLeave(paused, 'student', morning), false);
  assert.equal(isStudentOnLeave(paused, 'student', afternoon), true);
  assert.equal(isStudentOnLeave(paused, 'student', { ...afternoon, dueDate: '2026-12-02' }, 'assignment'), false);
  const opened = { attendancePauseHistory: [{ ...paused.attendancePause, until: '2026-12-03T00:00:00Z' }] };
  assert.equal(isStudentOnLeave(opened, 'student', afternoon), true);
  assert.equal(isStudentOnLeave(opened, 'student', { date: '2026-12-03', startTime: '07:00' }), false);
});

test('class closure suspends an existing attendance warning and reopening restores valid old warnings', async () => {
  const attendanceCase = { caseType: 'academic_warning', studentId: 'student', classId: 'classA',
    source: { kind: 'attendance' }, caseData: { module: '1' }, requiresResponse: true };
  let classroom = { studentIds: ['student'], attendancePause: { from: '2026-12-02T03:00:00Z' } };
  const caseRef = { id: 'case' };
  const classRef = { id: 'classA' };
  const lessons = ['2026-11-08', '2026-11-15', '2026-11-22', '2026-12-02'].map(date => ({
    data: () => ({ date, startTime: '14:00', hocPhan: 1, status: 'completed', studentAttendance: { student: 'absent' } }),
  }));
  const db = {
    collection: name => ({ where: () => name === 'lessons' ? 'lessons' : ({
      get: async () => ({ docs: [{ ref: caseRef, data: () => attendanceCase }] }),
    }) }),
    runTransaction: run => run({
      get: async ref => ref === 'lessons' ? { docs: lessons } : { data: () => ref === caseRef ? attendanceCase : classroom },
      update: (_ref, values) => Object.assign(attendanceCase, values),
    }),
  };
  await syncStudentPauseWarnings(db, classRef, {}, {}, ['student']);
  assert.equal(requiresSupportResponse(attendanceCase), false);
  classroom = { studentIds: ['student'], attendancePauseHistory: [
    { ...classroom.attendancePause, until: '2026-12-03T00:00:00Z' },
  ] };
  await syncStudentPauseWarnings(db, classRef, {}, {}, ['student']);
  assert.equal(requiresSupportResponse(attendanceCase), true);
});

test('enrollment excludes older shared work and attendance using the Vietnam day', () => {
  const classroom = { studentEnrollmentDates: { new: '2026-12-10' } };
  const before = '2026-12-09T16:59:00Z';
  const onDate = '2026-12-09T17:00:00Z';
  const work = { opensAt: before, dueDate: '2026-12-20' };
  assert.equal(isStudentEligible(classroom, 'existing', { date: before }), true);
  assert.equal(isStudentEligible(classroom, 'new', { date: before }), false);
  assert.equal(isStudentEligible(classroom, 'new', { date: onDate }), true);
  assert.equal(isStudentEligible(classroom, 'new', work, 'assignment'), false);
  assert.equal(isStudentEligible(classroom, 'new', work, 'exam'), false);
  assert.equal(isStudentEligible(classroom, 'new', { ...work, recipientId: 'new' }, 'exam'), true);
  assert.equal(isStudentEligible(classroom, 'new', { ...work, recipientIds: ['new', 'other'] }, 'assignment'), true);
});
