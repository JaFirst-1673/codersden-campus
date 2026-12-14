const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const { pcapMailDetails, pcapRecipientDetails } = require('./pcapMail');

const origin = 'https://codersden.tech';
const now = Date.parse('2026-12-01T14:00:00Z');
const paper = { key: 'paper_3', number: 3 };
const complete = {
  practice: { questionIds: ['q1'], answers: { q1: 'A' } },
  minitests: Object.fromEntries([1, 2, 3, 4, 5].map(slot => [slot, { status: 'passed' }])),
};
const completedModules = Object.fromEntries([1, 2, 3, 4, 5].map(module => [module, complete]));

test('inactivity reminder needs seven days, continues at the first unfinished module, and deduplicates an inactivity period', () => {
  const progress = { activity: { dates: ['2026-11-24', '2026-11-21'] }, modules: { 1: complete } };
  const reminder = at => pcapRecipientDetails({ kind: 'pcapInactivity', progress, origin, now: at });
  const message = reminder(now);
  assert.equal(message.recipientsLine, '7 ngày chưa ôn');
  assert.equal(message.url, origin + '/pcap-practice?module=2');
  assert.equal(message.version, reminder(now + 86400000).version);
  assert.match(reminder(now - 86400000).reason, /7 ngày gần đây/);
  const firstReminder = pcapRecipientDetails({ kind: 'pcapInactivity', progress: {}, origin, now });
  assert.equal(firstReminder.reason, undefined);
  assert.equal(firstReminder.url, origin + '/pcap-practice?module=1');
  assert.match(firstReminder.subject, /bắt đầu/);
  assert.match(firstReminder.pcapWarning.topic, /Chưa ghi nhận/);
  assert.match(message.pcapWarning.topic, /Cần tiếp tục/);
});

test('mock reminder qualifies only after all five modules and skips a learner who already submitted that paper', () => {
  const details = pcapMailDetails('pcapMockReminder', { className: 'Python 8' }, origin, paper);
  assert.equal(details.url, origin + '/pcap-practice?paper=paper_3');
  const reminder = progress => pcapRecipientDetails({ kind: 'pcapMockReminder', progress, paper, now });
  assert.match(reminder({ modules: { ...completedModules, 5: null } }).reason, /4\/5/);
  assert.match(reminder({ modules: completedModules, mockExam: { attempts: [{ examNumber: 3 }] } }).reason, /Đã nộp/);
  assert.equal(reminder({ modules: completedModules, mockExam: { attempts: [{ examNumber: 2 }] } }).version, 'paper_3');
});

test('mock result uses a submitted attempt, links directly to it, and includes a review topic', () => {
  const attempt = {
    id: 'AbCdEfG1234567890HiJ', examNumber: 3, status: 'submitted', timestamp: now, score: 50, passed: false,
    answers: { a: 'A' },
    questions: [{ key: 'a', correctAnswer: 'A' }, { key: 'b', correctAnswer: 'B', loCode: 'PCAP-31-03-2.1' }],
  };
  const result = attempt => pcapRecipientDetails({ kind: 'pcapMockGrade', progress: {}, attempt, origin, now });
  const message = result(attempt);
  assert.equal(message.url, origin + '/pcap-practice?mode=mockexam&attempt=' + attempt.id);
  const rows = Object.fromEntries(message.sections[0].rows);
  assert.equal(rows['Số câu đúng'], '1/2');
  assert.equal(rows['Kết quả'], 'Chưa đạt bài thi thử');
  assert.equal(rows['Nên ôn lại'], 'Học phần 2 (1 câu)');
  assert.match(result({ ...attempt, status: 'active' }).reason, /Chưa có lượt thi thử/);
});

test('the callable previews safely and lets educators resend PCAP mail through a new request', async () => {
  const file = join(__dirname, 'educationMail.js');
  const actual = createRequire(file);
  const attemptId = 'AbCdEfG1234567890HiJ';
  const lesson = { examNumber: 3, status: 'submitted', timestamp: now, score: 100, passed: true,
    answers: { a: 'A' }, questions: [{ key: 'a', correctAnswer: 'A' }] };
  const data = new Map([
    ['classes/class', { className: 'Python 8', teacherId: 'assigned', studentIds: ['student', 'blocked'] }],
    ['pcap_settings/access', { allowedStudentIds: ['student', 'outside'] }],
    ['users/student', { displayName: 'An' }],
    ['studentPersonalProfiles/student', { contactEmail: 'an@example.com' }],
    ['users/blocked', { displayName: 'Bình', personalEmail: 'binh@example.com' }],
    ['users/outside', { displayName: 'Cường', personalEmail: 'cuong@example.com' }],
    ['pcap_progress/student', { mockExam: { attempts: [{ attemptId, timestamp: now }] } }],
    [`pcap_mock_attempts/student/attempts/${attemptId}`, lesson],
  ]);
  const collection = (path, parent = null) => ({
    parent,
    where: (field, operator, value) => ({ get: async () => ({ docs: [...data]
      .filter(([key, row]) => key.startsWith(`${path}/`) && (operator === 'array-contains'
        ? row[field]?.includes(value) : row[field] === value))
      .map(([key, row]) => ({ id: key.split('/').at(-1), data: () => row })) }) }),
    doc: id => {
    const key = `${path}/${id}`;
    const ref = {
      id, parent: { parent },
      get: async () => ({ id, ref, exists: data.has(key), data: () => data.get(key) }),
      collection: name => collection(`${key}/${name}`, ref),
      create: async value => {
        if (data.has(key)) throw Object.assign(new Error('Already exists'), { code: 6 });
        data.set(key, value);
      },
      update: async value => {
        const previous = data.get(key);
        const next = { ...previous, ...value };
        if (value.progressLogs?.elements) next.progressLogs = [...previous.progressLogs, ...value.progressLogs.elements];
        data.set(key, next);
      },
    };
    return ref;
  } });
  const db = {
    collection,
    getAll: (...refs) => Promise.all(refs.filter(ref => ref.get).map(ref => ref.get())),
    runTransaction: run => run({ get: ref => ref.get(), set: (ref, value) => ref.update(value),
      create: (ref, value) => ref.create(value), update: (ref, value) => ref.update(value) }),
  };
  const sent = [];
  let transportFailure = false;
  let uid = 'unassigned';
  let role = 'teacher';
  const mocks = {
    './access': { requireAccount: async () => ({ db, uid, user: { role } }) },
    './emailHelpers': { verifyEmailTransport: async () => ({ success: true }),
      sendEmail: async mail => {
        if (transportFailure) return { success: false, failure: 'delivery' };
        sent.push(mail);
        return { success: true };
      } },
    './secrets': { gmailUser: 'TEST_USER', gmailAppPassword: 'TEST_PASSWORD' },
  };
  const exports = {};
  runInNewContext(readFileSync(file, 'utf8'), { exports, URLSearchParams, require: id => mocks[id] || actual(id) });
  const request = (action, options = {}) => exports.educationMail.run({
    data: { kind: 'pcapMockGrade', resourceId: 'class', action, ...options },
  });
  await assert.rejects(request('preview'), { code: 'permission-denied' });
  uid = 'assigned';
  const preview = await request('preview');
  assert.equal(Array.from(preview.recipients, recipient => recipient.id).join(','), 'student');
  const personal = await request('preview', { previewStudentId: 'student' });
  assert.match(personal.html, new RegExp(`mode=mockexam&amp;attempt=${attemptId}`));
  assert.match(personal.html, /brand\/mail-icons\/examGrade.png/);
  assert.equal(sent.length, 0);
  const selected = { studentIds: ['student'], requestId: 'pcap-message' };
  assert.equal((await request('send', selected)).sent, 1);
  assert.equal(sent[0].to, 'an@example.com');
  assert.equal(sent[0].subject, personal.subject);
  assert.match(sent[0].subject, /^\[Coder's Den\] PCAP/);
  await request('send', selected);
  assert.equal(sent.length, 1);
  const resendPreview = await request('preview');
  assert.equal(resendPreview.recipients[0].reason, '');
  assert.ok(resendPreview.recipients[0].lastSentAt);
  assert.equal((await request('send', { ...selected, requestId: 'pcap-resend' })).sent, 1);
  assert.equal(sent.length, 2);

  // Start the onboarding scenario with no practice or mock submissions.
  data.set('pcap_progress/student', {});
  const warning = { ...selected, kind: 'pcapInactivity', requestId: 'pcap-warning' };
  const warningPreview = await request('preview', { kind: 'pcapInactivity', previewStudentId: 'student' });
  assert.match(warningPreview.subject, /Nhắc bắt đầu ôn tập/);
  assert.equal(sent.length, 2);
  const summary = await request('send', warning);
  assert.equal(summary.warningsCreated, 1);
  assert.equal(summary.warningsUpdated, 0);
  const repeated = await request('send', { ...warning, requestId: 'pcap-warning-resend' });
  assert.equal(repeated.warningsCreated, 0);
  assert.equal(repeated.warningsUpdated, 1);
  const cases = [...data].filter(([path]) => path.startsWith('risk_cases/')).map(([, record]) => record);
  assert.equal(cases.length, 1);
  assert.equal(cases[0].requiresResponse, true);
  assert.match(cases[0].caseData.topic, /PCAP · Chưa ghi nhận lần ôn tập/);
  assert.match(cases[0].progressLogs.at(-1).note, /Đã gửi lại/);

  data.set('pcap_progress/student', { activity: { dates: ['2020-01-01'] } });
  transportFailure = true;
  const failed = await request('send', { ...warning, requestId: 'inactivity-failed' });
  assert.equal(failed.sent, 0);
  assert.equal(failed.warningsCreated, 0);
  assert.equal([...data.keys()].filter(path => path.startsWith('risk_cases/')).length, 1);
  transportFailure = false;
  const inactivity = await request('send', { ...warning, requestId: 'inactivity-sent' });
  assert.equal(inactivity.warningsCreated, 1);
  assert.ok([...data.values()].some(record => record.caseData?.topic === 'PCAP · Cần tiếp tục ôn tập'));

  const riskOptions = { kind: 'riskWarning', resourceId: 'student' };
  await assert.rejects(request('preview', riskOptions), { code: 'permission-denied' });
  role = 'coordinator';
  await assert.rejects(request('preview', riskOptions), { code: 'permission-denied' });
  role = 'admin';
  data.set('users/student', { ...data.get('users/student'), role: 'student' });
  for (const [daysAgo, score, status] of [[2, 3, 'present'], [3, 3, 'absent'], [16, 7, 'late'], [17, 7, 'present']]) {
    data.set(`lessons/risk-${daysAgo}`, {
      classId: 'class', date: Date.now() - daysAgo * 86400000,
      studentScores: { student: score }, studentAttendance: { student: status },
    });
  }
  data.set('assignments/risk-draft', { classId: 'class', dueDate: '2000-01-01' });
  data.set('submissions/risk-draft', { studentId: 'student', assignmentId: 'risk-draft', status: 'draft' });
  data.set('pcap_progress/student', {});
  const riskPreview = await request('preview', { ...riskOptions, previewStudentId: 'student' });
  assert.match(riskPreview.subject, /Cảnh báo theo dõi học tập · Nguy cơ cao/);
  assert.match(riskPreview.html, /Mức độ theo dõi/);
  assert.match(riskPreview.html, /Chuyên cần[\s\S]*75%/);
  assert.match(riskPreview.html, /Điểm trung bình buổi học thấp/);
  assert.match(riskPreview.html, /Tỷ lệ nộp bài đã đến hạn[\s\S]*>0%</);
  assert.match(riskPreview.html, /Trạng thái ôn luyện PCAP[\s\S]*Chưa tham gia/);
  assert.match(riskPreview.html, /Xu hướng học tập[\s\S]*Đang giảm/);
  assert.match(riskPreview.html, /Lý do nhận cảnh báo[\s\S]*Tỷ lệ nộp bài thấp/);
  assert.match(riskPreview.html, /5\/10/);
  const riskSend = { ...riskOptions, studentIds: ['student'], requestId: 'risk-warning' };
  const initialRiskSend = await request('send', riskSend);
  assert.equal(initialRiskSend.sent, 1);
  assert.equal(initialRiskSend.warningsCreated, 1);
  assert.equal(sent.at(-1).to, 'an@example.com');
  assert.equal(sent.at(-1).subject, riskPreview.subject);
  assert.match(sent.at(-1).text, /Xu hướng học tập: Đang giảm/);
  const riskCase = () => [...data.values()].find(item => item.source?.kind === 'riskWarning');
  assert.equal(riskCase().requiresResponse, false);
  assert.match(riskCase().caseData.description, /Mức độ theo dõi: Nguy cơ cao/);
  assert.ok((await request('preview', riskOptions)).recipients[0].lastSentAt);
  const sentCount = sent.length;
  await request('send', riskSend);
  assert.equal(sent.length, sentCount);
  assert.equal((await request('send', { ...riskSend, requestId: 'risk-resend' })).warningsUpdated, 1);
  assert.match(riskCase().progressLogs.at(-1).note, /Đã gửi lại email cảnh báo/);
  data.set('submissions/risk-draft', { ...data.get('submissions/risk-draft'), status: 'submitted' });
  const mediumPreview = await request('preview', { ...riskOptions, previewStudentId: 'student' });
  assert.match(mediumPreview.subject, /Cảnh báo theo dõi học tập · Cần chú ý/);
  assert.match(mediumPreview.html, /Tỷ lệ nộp bài đã đến hạn[\s\S]*>100%</);
  assert.doesNotMatch(mediumPreview.html, /Tỷ lệ nộp bài thấp/);
  data.set('classes/class', { ...data.get('classes/class'), attendancePause: { from: '2020-01-01' } });
  assert.match((await request('preview', riskOptions)).recipients[0].reason, /không có lớp đang học/);
});

test('recent mock or undated practice never triggers a false onboarding reminder',()=>{
 const check=progress=>pcapRecipientDetails({kind:'pcapInactivity',origin,progress,now});
 assert.match(check({mockExam:{attempts:[{timestamp:now}]}}).reason,/7 ngày/);
 assert.match(check({modules:{1:complete}}).reason,/thiếu ngày/);
});

test('passing score works without a legacy passed flag', () => {
  const message = pcapRecipientDetails({ kind:'pcapMockGrade', progress:{}, origin, now,
    attempt:{ id:'demo', timestamp:now, examNumber:2, score:80, status:'submitted', questions:[{key:1,correctAnswer:'A'}], answers:{1:'A'} } });
  assert.match(JSON.stringify(message.sections), /Đạt bài thi thử/);
});
