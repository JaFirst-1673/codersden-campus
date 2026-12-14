const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deliveryRef, deliveryStatus, finishDelivery, mailVersion, reserveDelivery } = require('./educationMailHistory');

test('compares the configured change indicators and ignores report republish timestamps', () => {
  const version = (kind, resource, result, absence) => mailVersion(kind, resource, result, 'student', absence);
  assert.notEqual(version('attendance', {}, null, { count: 3 }), version('attendance', {}, null, { count: 4 }));
  assert.equal(version('attendance', {}, null, { count: 3, lessonId: 'first' }),
    version('attendance', {}, null, { count: 3, lessonId: 'second' }));
  assert.notEqual(version('assignment', { dueDate: '2026-12-01' }), version('assignment', { dueDate: '2026-12-02' }));
  assert.notEqual(version('exam', { closesAt: '2026-12-01' }), version('exam', { closesAt: '2026-12-02' }));
  assert.notEqual(version('examGrade', {}, { score: 7 }), version('examGrade', {}, { score: 8 }));
  assert.notEqual(version('assignmentGrade', {}, { grade: 7 }), version('assignmentGrade', {}, { grade: 8 }));

  const report = (reviewContent, lastUpdated) => ({ periodicStudentReports: { student: { reviewContent, lastUpdated, isPublished: true } } });
  assert.equal(version('report', report('Tốt', 1)), version('report', report('Tốt', 2)));
  assert.notEqual(version('report', report('Tốt', 1)), version('report', report('Tiến bộ', 2)));
});

test('blocks concurrent and unchanged sends by recipient and permits retry or a changed count', async () => {
  const documents = new Map();
  let queue = Promise.resolve();
  const db = {
    collection: () => ({ doc: id => ({ id }) }),
    runTransaction: operation => {
      const result = queue.then(() => operation({
        get: async ref => ({ data: () => documents.get(ref.id) }),
        set: (ref, value) => documents.set(ref.id, { ...documents.get(ref.id), ...value }),
        update: (ref, value) => documents.set(ref.id, { ...documents.get(ref.id), ...value }),
      }));
      queue = result.catch(() => {});
      return result;
    },
  };
  const target = deliveryRef(db, 'attendance', ['class', '8'], 'student');
  assert.notEqual(target.id, deliveryRef(db, 'attendance', ['class', '7'], 'student').id);
  const student = { delivery: target, version: 'three', absence: { count: 3 } };
  assert.deepEqual(await Promise.all([
    reserveDelivery(db, student, 'first'),
    reserveDelivery(db, student, 'overlap'),
  ]), [true, false]);
  await finishDelivery(db, student, 'first', false);
  assert.equal(await reserveDelivery(db, student, 'retry'), true);
  await finishDelivery(db, student, 'retry', true);
  assert.equal(await reserveDelivery(db, student, 'duplicate'), false);
  assert.deepEqual(await Promise.all([
    reserveDelivery(db, student, 'pcap-resend', 'pcapInactivity'),
    reserveDelivery(db, student, 'overlapping-resend', 'pcapInactivity'),
  ]), [true, false]);
  await finishDelivery(db, student, 'pcap-resend', true);

  const projectDelivery = deliveryRef(db, 'projectReminder', 'project', 'student');
  const oldOverdueDelivery = deliveryRef(db, 'projectOverdue', 'project', 'student');
  documents.set(projectDelivery.id, { sentAt: 10, version: 'old-work' });
  documents.set(oldOverdueDelivery.id, { sentAt: 20, version: 'old-overdue' });
  const project = { delivery: projectDelivery, oldOverdueDelivery, version: 'new-work' };
  const readStatus = () => deliveryStatus(documents.get(projectDelivery.id), project, 'projectReminder', Date.now(),
    documents.get(oldOverdueDelivery.id));
  project.history = readStatus();
  assert.equal(project.history.nextReminderNumber, 3);
  assert.equal(project.history.lastSentAt, 20);
  assert.deepEqual(await Promise.all([
    reserveDelivery(db, project, 'project-reminder', 'projectReminder'),
    reserveDelivery(db, project, 'project-overdue', 'projectOverdue'),
  ]), [true, false]);
  await finishDelivery(db, project, 'project-reminder', true);
  assert.equal(readStatus().nextReminderNumber, 4);
  assert.equal(await reserveDelivery(db, project, 'outdated', 'projectOverdue'), false);

  const next = { ...student, version: 'four', absence: { count: 4 } };
  const status = deliveryStatus(documents.get(target.id), next, 'attendance', Date.now());
  assert.ok(status.lastSentAt);
  assert.equal(status.changed, true);
  assert.match(status.change, /từ 3 thành 4 buổi/);
  assert.equal(await reserveDelivery(db, next, 'new-version'), true);
});

test('report reissue allows a fresh link without duplicating deliveries made before versioned mail', () => {
  const report = { reviewContent: 'Tốt', publicationVersion: 'v2', lastUpdated: { toMillis: () => 500 } };
  const version = row => mailVersion('report', { periodicStudentReports: { me: row } }, null, 'me');
  const learner = { report, version: version(report) };
  const previous = version({ ...report, publicationVersion: 'v1' });
  const legacy = version({ ...report, publicationVersion: null });
  const blocked = (version, sentAt) => deliveryStatus({ version, sentAt }, learner, 'report', 1000).blocked;
  assert.ok(blocked(learner.version, 700));
  assert.ok(blocked(legacy, 700));
  assert.equal(blocked(legacy, 400), '');
  assert.equal(blocked(previous, 400), '');
});

test('report mail uses the published summary and shows missing attendance separately', () => {
  const { recipientSections } = require('./educationMailDetails');
  const [summary] = recipientSections('report', {
    report: { isPublished: true, finalSummary: { gpa10: 8.200000000000001, letter: 'B' } },
    reportAttendance: { total: 0, missing: 12, present: 0, absent: 0, excused: 0 },
  }, {});
  const rows = Object.fromEntries(summary.rows);
  assert.equal(rows['Điểm tổng kết'], '8,2 / 10 điểm');
  assert.equal(rows['Chuyên cần'], '');
  assert.equal(rows['Chưa điểm danh'], '12 buổi');
});
