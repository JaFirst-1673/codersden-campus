const { HttpsError } = require('firebase-functions/v2/https');
const { dateTime, dayLabel } = require('./educationMailDetails');
const { isPcapModuleComplete, moduleNumbers } = require('./pcapProgressStatus');
const { loadStudentNotificationEmails } = require('./notificationEmail');

const pcapMailTemplates = {
  pcapInactivity: ['classes', 'PCAP · Nhắc ôn tập', 'Hãy mở lộ trình PCAP để xem học phần cần ôn.', 'Mở lộ trình ôn tập'],
  pcapMockReminder: ['classes', 'PCAP · Nhắc làm bài thi thử', 'Bạn đã hoàn thành phần ôn tập và có thể làm đề thi thử bên dưới.', 'Mở đề thi thử'],
  pcapMockGrade: ['classes', 'PCAP · Kết quả thi thử', 'Bạn có thể xem lại bài làm và dùng kết quả để chọn phần cần ôn thêm.', 'Xem lại bài làm'],
};
const isPcapMail = kind => Object.hasOwn(pcapMailTemplates, kind);
const pcapMailIcons = { pcapInactivity: 'attendance', pcapMockReminder: 'exam', pcapMockGrade: 'examGrade' };
const practicePath = '/pcap-practice';
const unsignedId = /^[a-zA-Z0-9]{20}$/;
const paperName = number => `Đề ${String(number).padStart(2, '0')}`;

async function loadPcapMailPaper(db, paperKey) {
  if (typeof paperKey !== 'string' || !/^paper_[1-9][0-9]{0,8}$/.test(paperKey)) {
    throw new HttpsError('invalid-argument', 'Vui lòng chọn đề thi thử PCAP.');
  }
  const paper = (await db.collection('pcap_mock_exams').doc(paperKey).get()).data();
  const ids = paper?.questionIds;
  if (!Array.isArray(ids) || ids.length !== 40 || new Set(ids).size !== 40 || !Number.isInteger(paper.examNumber)) {
    throw new HttpsError('failed-precondition', 'Đề thi thử chưa đủ câu hỏi.');
  }
  const questions = await db.getAll(...ids.map(id => db.collection('question_bank').doc(id)));
  if (!questions.every(doc => doc.exists && doc.data().type === 'mc' && doc.data().pcapPool === 'exam')) {
    throw new HttpsError('failed-precondition', 'Đề thi thử có câu hỏi không còn khả dụng.');
  }
  return { key: paperKey, number: paper.examNumber };
}

function pcapMailDetails(kind, classroom, origin, paper) {
  const [, subject, intro, button] = pcapMailTemplates[kind];
  const url = `${origin}${practicePath}${paper ? `?${new URLSearchParams({ paper: paper.key })}` : ''}`;
  const className = classroom.className || 'Lớp học';
  return {
    kind, intro, button, url, className, brand: 'Coder’s Den',
    subject: paper ? `${subject} · ${paperName(paper.number)}` : subject,
    title: paper ? `Thi thử PCAP · ${paperName(paper.number)}` : 'Ôn luyện PCAP',
    sections: [{ heading: 'Thông tin học tập', rows: [
      ['Lớp', className], ['Chương trình', 'PCAP – Python'],
      ...(paper ? [['Đề thi thử', paperName(paper.number)], ['Thời lượng', '65 phút'], ['Số câu', '40 câu'], ['Mốc đạt', '70%']] : []),
    ] }],
  };
}

function pcapRecipientDetails({ kind, progress, paper, attempt, origin, now }) {
  const incomplete = moduleNumbers.filter(number => !isPcapModuleComplete(progress.modules?.[number]));
  if (kind === 'pcapInactivity') {
    if (!incomplete.length) return { reason: 'Đã hoàn thành 5 học phần' };
    const { last, days, evidence } = require('./pcapStudy').lastStudy(progress, now);
    if (last === null && evidence) return { reason: 'Đã có kết quả nhưng thiếu ngày ôn' };
    if (days !== null && days < 7) return { reason: 'Có hoạt động ôn tập trong 7 ngày gần đây' };
    const module = String(incomplete[0]);
    const recipientsLine = days === null ? 'Chưa ghi nhận lần ôn tập nào' : `${days} ngày chưa ôn`;
    return {
      version: last === null ? 'no-activity' : String(last),
      url: `${origin}${practicePath}?${new URLSearchParams({ module })}`,
      subject: days === null ? 'PCAP · Nhắc bắt đầu ôn tập' : 'PCAP · Nhắc tiếp tục ôn tập',
      intro: days === null
        ? `Hệ thống chưa ghi nhận lượt ôn PCAP nào của bạn. Hãy mở Học phần ${module} để bắt đầu ôn tập.`
        : `Bạn đã gián đoạn ôn PCAP ${days} ngày. Hãy quay lại Học phần ${module} để tiếp tục ôn tập.`,
      button: days === null ? 'Bắt đầu ôn PCAP' : 'Tiếp tục ôn PCAP',
      recipientsLine,
      pcapWarning: {
        topic: days === null ? 'PCAP · Chưa ghi nhận lần ôn tập nào' : 'PCAP · Cần tiếp tục ôn tập',
        description: days === null
          ? `Hệ thống chưa ghi nhận lượt ôn PCAP nào. Giáo viên đã gửi email nhắc bắt đầu ôn Học phần ${module}.`
          : `Học viên đã gián đoạn ôn PCAP ${days} ngày. Giáo viên đã gửi email nhắc tiếp tục ôn Học phần ${module}.`,
        module,
      },
      sections: [{
        heading: 'Tiến độ ôn tập', rows: [['Lần ôn gần nhất', last === null ? 'Chưa ghi nhận' : dayLabel(last)],
          ['Thời gian gián đoạn', days === null ? '' : `${days} ngày`],
          ['Đã hoàn thành', `${5 - incomplete.length}/5 học phần`], ['Học phần cần ôn', `Học phần ${module}`]],
      }],
    };
  }
  if (kind === 'pcapMockReminder') {
    if (incomplete.length) return { reason: `Chưa mở thi thử · Đã hoàn thành ${5 - incomplete.length}/5 học phần` };
    if ((progress.mockExam?.attempts || []).some(row => row.examNumber === paper.number)) {
      return { reason: `Đã nộp ${paperName(paper.number).toLowerCase()}` };
    }
    return { version: paper.key, recipientsLine: 'Đã hoàn thành 5 học phần', sections: [] };
  }
  if (attempt?.status !== 'submitted' || !Array.isArray(attempt.questions) || !attempt.questions.length
      || !Number.isInteger(attempt.examNumber) || !Number.isFinite(attempt.score)) {
    return { reason: 'Chưa có lượt thi thử đã nộp trên hệ thống' };
  }
  const incorrect = attempt.questions.filter(question => attempt.answers?.[question.key] !== question.correctAnswer);
  const needsReview = new Map();
  for (const question of incorrect) {
    const [, module] = /^PCAP-31-03-([1-5])\./.exec(question.loCode || '') || [];
    if (module) needsReview.set(module, (needsReview.get(module) || 0) + 1);
  }
  const topics = [...needsReview].sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([module, missed]) => `Học phần ${module} (${missed} câu)`).join(', ');
  const exam = paperName(attempt.examNumber);
  return {
    version: `${attempt.id}:${attempt.score}`,
    title: `Thi thử PCAP · ${exam}`,
    subject: `PCAP · Kết quả thi thử · ${exam}`,
    url: `${origin}${practicePath}?${new URLSearchParams({ mode: 'mockexam', attempt: attempt.id })}`,
    recipientsLine: `${exam} · ${attempt.score}%`,
    sections: [{ heading: 'Kết quả lượt thi gần nhất', rows: [
      ['Đã nộp lúc', dateTime(attempt.timestamp)], ['Thời lượng đề', '65 phút'], ['Điểm', `${attempt.score}%`],
      ['Số câu đúng', `${attempt.questions.length - incorrect.length}/${attempt.questions.length}`],
      ['Kết quả', attempt.score >= 70 ? 'Đạt bài thi thử' : 'Chưa đạt bài thi thử'], ['Mốc đạt', '70%'],
      ['Nên ôn lại', topics],
    ] }],
  };
}

async function loadPcapMailRecipients({ db, kind, classroom, onlyStudentId, paper, origin, validId }) {
  const ids = [...new Set(classroom.studentIds || [])].filter(id => validId(id)
    && (!onlyStudentId || id === onlyStudentId) && (classroom.studentStatuses?.[id]?.status || 'active') === 'active');
  if (!ids.length) return [];
  const [access, profiles] = await Promise.all([
    db.collection('pcap_settings').doc('access').get(),
    db.getAll(...ids.map(id => db.collection('users').doc(id))),
  ]);
  const allowed = new Set(access.data()?.allowedStudentIds || []);
  const learners = profiles.filter(profile => allowed.has(profile.id) && profile.exists);
  if (!learners.length) return [];
  const [progressRows, emails] = await Promise.all([
    db.getAll(...learners.map(profile => db.collection('pcap_progress').doc(profile.id))),
    loadStudentNotificationEmails(db, learners.map(profile => [profile.id, profile.data()])),
  ]);
  const progressById = new Map(progressRows.map(snapshot => [snapshot.id, snapshot.data() || {}]));
  const attemptByStudent = new Map();
  if (kind === 'pcapMockGrade') {
    const refs = learners.flatMap(profile => {
      const attempts = progressById.get(profile.id).mockExam?.attempts || [];
      const latest = [...attempts].reverse()
        .filter(row => typeof row?.attemptId === 'string' && unsignedId.test(row.attemptId))
        .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))[0];
      return latest ? [db.collection('pcap_mock_attempts').doc(profile.id).collection('attempts').doc(latest.attemptId)] : [];
    });
    if (refs.length) {
      for (const snapshot of await db.getAll(...refs)) {
        if (snapshot.exists) attemptByStudent.set(snapshot.ref.parent.parent.id, { ...snapshot.data(), id: snapshot.id });
      }
    }
  }
  const now = Date.now();
  return learners.map(profile => {
    const { displayName, name } = profile.data();
    const email = emails.get(profile.id) || '';
    const progress = progressById.get(profile.id) || {};
    const details = pcapRecipientDetails({
      kind, progress: { ...progress, modules: progress.verifiedModules || {} }, paper, attempt: attemptByStudent.get(profile.id), origin, now,
    });
    return {
      version: 'unavailable', ...details, id: profile.id, name: displayName || name || 'Học viên', email,
      reason: details.reason || (!email ? 'Thiếu email nhận thông báo hợp lệ' : ''),
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

module.exports = { isPcapMail, loadPcapMailPaper, loadPcapMailRecipients, pcapMailDetails, pcapMailIcons, pcapMailTemplates, pcapRecipientDetails };
