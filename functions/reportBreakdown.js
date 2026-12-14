const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { roles, id, canMonitor } = require('./proctoring/policy');
const { isWorkLearner } = require('./workAudience');
const { isPublished } = require('./examPaper');
const { resolveExamVariant } = require('./examVariants');
const { answerReleaseAt } = require('./examAnswerRelease');

const numeric = value => Number.isFinite(value) ? value : null;
const feedback = value => typeof value === 'string' ? value.trim() : '';
// Match the section budget and rounding in the grading editor.
function essayLimits(questions, pool) {
  const points = questions.map(q => {
    const prefix = String(q.prompt || q.questionText || '').replace(/<[^>]*>/g,'').trim()
      .match(/^(?:câu\s+\d+\s*[.:-]?\s*)?\(\s*(\d+(?:[.,]\d+)?)\s*điểm\s*\)/i);
    const value = numeric(q.points) ?? (prefix ? Number(prefix[1].replace(',','.')) : null);
    return value == null ? null : Math.round(value * 100);
  });
  let left = Math.round(pool * 100) - points.reduce((n,p) => n + (p ?? 0), 0);
  let count = points.filter(p => p === null).length;
  if (left < 0) return [];
  return points.map(p => {
    if (p !== null) return p / 100;
    const part = Math.floor(left / count--);
    left -= part;
    return part / 100;
  });
}

function gradedParts(work, result) {
  const g = result.itemizedGrades || {};
  const total = Number(work.totalPoints || 10);
  const parts = [];
  const add = (label, item, max) => {
    if (!item || (numeric(item.score) === null && !item.excluded && !feedback(item.feedback))) return;
    parts.push({ label, score: item.excluded ? null : numeric(item.score), excluded: !!item.excluded,
      max: numeric(item.maxScore) ?? numeric(max), feedback: feedback(item.feedback) });
  };
  if (work.mcQuestions?.length) add('Trắc nghiệm', { score: g.mcScore }, work.points_mc || total);
  for (const [label, items, questions, pool] of [
    ['Tự luận', g.essayGrades, work.essayQuestions, work.points_essay],
    ['Lập trình', g.codeGrades, work.codeProblems, work.points_code],
  ]) {
    if (!Array.isArray(items)) continue;
    const limits = label === 'Tự luận' ? essayLimits(questions || [], pool || total) : [];
    items.forEach((item, i) => {
      const max = limits[i] ?? questions?.[i]?.points ?? (items.length === 1 ? pool || total : null);
      add(label + ' ' + (i+1), item, max);
    });
  }
  if (g.linkGrade?.score || g.linkGrade?.feedback || !parts.length || work.points_file) {
    add('Tệp hoặc liên kết', g.linkGrade, work.points_file || total);
  }
  if (result.manualDeduction > 0) add('Điểm trừ', { score: -result.manualDeduction }, null);
  return { parts, feedback: feedback(result.generalFeedback || result.teacherFeedback), total };
}

// Old snapshots have no work ID. Attach comments only on a unique match with the same published mark.
async function loadBreakdown(db, lesson, studentId) {
  const { classId, hocPhan } = lesson;
  const classroom = { studentIds: [studentId] };
  const query = async (table, scope, fields) => {
    const snap = await db.collection(table).where('classId','==',classId).where(...scope).select(...fields).get();
    return snap.docs.map(doc => ({...doc.data(), key: doc.id}));
  };
  const groups = await Promise.all(['BTVN','Bài thi'].map(async type => {
    const exam = type === 'Bài thi';
    const field = exam ? 'examId' : 'assignmentId';
    const [works, submissions] = await Promise.all([
      query(exam ? 'exams' : 'assignments', ['hocPhan','==',hocPhan],
        ['title','totalPoints','recipientIds','recipientId','status','isHidden','points_file','points_mc','points_essay','points_code',
          'mcQuestions','essayQuestions','codeProblems','paperVariants','paperMode','paperAssignments','durationMinutes','opensAt','dueDate','endTime','startTime','closesAt','scheduleDisabled']),
      query(exam ? 'examResults' : 'submissions',['studentId','==',studentId],
        [field,'score','grade','totalScore','generalFeedback','teacherFeedback','itemizedGrades','status','isPublished','gradedAt','paperCode','manualDeduction']),
    ]);
    const eligible = works.filter(w => !w.isHidden && !['draft','hidden','cancelled','canceled'].includes(w.status)
      && isWorkLearner(w, classroom, studentId));
    return Promise.all(eligible.map(async work => {
      if (eligible.filter(w => w.title === work.title).length !== 1) return null;
      const matches = submissions.filter(s => s[field] === work.key && (exam ? isPublished(s) : s.status === 'graded'));
      if (matches.length !== 1) return null;
      const result = matches[0];
      const raw = exam ? result.score ?? result.totalScore : result.grade;
      if (!Number.isFinite(raw)) return null;
      if (exam) {
        const now = Date.now();
        const release = await answerReleaseAt(db, { get: q => q.get() }, work.key, work, now);
        if (release == null || release > now) return null;
      }
      const paper = exam ? resolveExamVariant(work, result, studentId) : work;
      const details = gradedParts(paper, result);
      return { title: work.title, type, score: raw / details.total * 10, ...details };
    }));
  }));
  return groups.flat().filter(Boolean);
}

exports.readReportBreakdown = onCall(async request => {
  const { db, uid, user } = await requireAccount(request, ['student','parent','admin','teacher']);
  const sid = id(request.data?.studentId);
  const lessonId = id(request.data?.lessonId);
  const [lessonSnap] = await db.getAll(db.doc('lessons/'+lessonId), {
    fieldMask: ['classId','hocPhan','buoi','periodicStudentReports.'+sid+'.isPublished'],
  });
  const lesson = lessonSnap.data();
  const deny = () => { throw new HttpsError('permission-denied','Không có quyền đọc chi tiết báo cáo.'); };
  if (!lesson?.classId || Number(lesson.buoi) !== 12) deny();
  const cls = (await db.doc('classes/'+lesson.classId).get()).data();
  if (!cls?.studentIds?.includes(sid)) deny();
  const own = (uid === sid && roles(user).includes('student')) || (roles(user).includes('parent') && user.studentId === sid);
  if (!canMonitor(uid,user,lesson,cls) && !(own && lesson.periodicStudentReports?.[sid]?.isPublished === true)) deny();
  return loadBreakdown(db, lesson, sid);
});
exports.gradedParts = gradedParts;
