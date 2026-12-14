import { memberScore, missingProjectScore } from './gradebookProjects';
import { assignedTo, workScore, attendanceSummary, orderedExams, scoreOnTen } from './gradebookScores';
import { isStudentExempt } from './studentPause';
import { workTime } from './learnerWorkStatus';

export const getGradeLabel = (score) => {
    if (score === null || score === undefined) return null;
    if (score >= 8)   return 'Giỏi';
    if (score >= 6.5) return 'Khá';
    if (score >= 5)   return 'Trung bình';
    return 'Yếu';
};

const round = (n) => Math.round((n + 1e-10) * 100) / 100;
const mean = (values) => {
  const numbers = values.filter(Number.isFinite);
  return numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : 0;
};
export function savedGrade(report) {
  const score = report?.finalSummary?.gpa10;
  return report?.isPublished === true && score != null && String(score).trim() && Number.isFinite(Number(score))
    ? report.finalSummary
    : null;
}

export function finalWeights(hasHomework, hasExams, hasProject) {
  const asm = hasHomework || (!hasExams && !hasProject) ? 15 : 0;
  const examTotal = hasExams && !hasProject ? 95 - asm : !hasExams && hasProject ? 0 : 40;
  return { daily: 5, asm, examTotal, cap: 95 - asm - examTotal };
}

export function calculateSummary(buoi, dailyScores, grades, capstone, hasProject = capstone != null) {
  const stage = buoi <= 4 ? 1 : buoi <= 9 ? 2 : 3;
  const homework = grades.filter((g) => g.type === 'BTVN');
  const exams = grades.filter((g) => g.type === 'Bài thi').map((g) => g.score);
  const weights =
    stage === 1
      ? { daily: 10, asm: 40, exam1: 50, exam2: 0, cap: 0 }
      : stage === 2
        ? { daily: 5, asm: 15, exam1: 30, exam2: 50, cap: 0 }
        : finalWeights(homework.length > 0, exams.length > 0, hasProject);
  if (stage < 3 && !homework.length) {
    weights.exam1 += weights.asm;
    weights.asm = 0;
  }
  const daily = mean(dailyScores),
    avgAsm = mean(homework.map((g) => g.score)),
    avgExam = mean(exams);
  const [exam1 = null, exam2 = null] = exams;
  const examPoints = stage === 3 ? avgExam * weights.examTotal : (exam1 ?? 0) * weights.exam1 + (exam2 ?? 0) * weights.exam2;
  const missingFinalWork = (hasProject && !Number.isFinite(capstone))
    || (!hasProject && !exams.length) || grades.some(g => !Number.isFinite(g.score));
  const pending = !dailyScores.some(Number.isFinite) || (stage === 3 && missingFinalWork);
  const gpa10 = pending ? null : round(
    (daily * weights.daily + avgAsm * weights.asm + examPoints + (capstone ?? 0) * weights.cap) / 100,
  );
  const converted = pending ? {letter: null, gpa4: null} : convertGradeToGPA(gpa10);
  return {
    version: 1,
    stage,
    weights,
    daily: dailyScores.some(Number.isFinite) ? round(daily) : null,
    avgAsm: homework.some(g => Number.isFinite(g.score)) ? round(avgAsm) : null,
    avgExam: exams.some(Number.isFinite) ? round(avgExam) : null,
    exam1,
    exam2,
    capstone: hasProject ? capstone ?? null : null,
    hasAsm: homework.length > 0,
    gpa10,
    ...converted,
  };
}

export function gradeSnapshot(lesson, sid, lessons, sources) {
  const { buoi, hocPhan } = lesson;
  const dailyRecords = lessons
    .filter(
      (l) =>
        l.status === 'completed' && !isStudentExempt(sources.classroom, sid, l) &&
        Number(l.hocPhan) === Number(hocPhan) &&
        l.buoi > 0 &&
        Number(l.buoi) <= Number(buoi),
    )
    .sort((a, b) => a.buoi - b.buoi)
    .map((l) => ({
      key: l.key || String(l.buoi),
      buoi: l.buoi,
      hocPhan,
      date: l.date || l.scheduledDate || null,
      score: l.studentScores?.[sid] ?? null,
      attendance: l.studentAttendance?.[sid] ?? null,
      evaluation: l.studentEvaluations?.[sid] ?? null,
    }));
  const cutoff = workTime(lesson.date || lesson.scheduledDate);
  const visible = (d, kind) => Number(d.hocPhan) === Number(hocPhan) && assignedTo(d, sid)
    && !isStudentExempt(sources.classroom, sid, d, kind);
  const row = (d, type, score, result) => ({
    title: d.title || type,
    type,
    dueDate: d.dueDate ?? null,
    score: scoreOnTen(score, d.totalPoints),
    ...(sources.forReview && {
      missed: score === 0 && (!result || result.status === 'draft'),
      submitted: Boolean(result && ['submitted','completed','graded'].includes(result.status)),
      late: result?.isLate === true,
      feedback: result?.status === 'graded' && score != null
        ? result.generalFeedback || result.teacherFeedback || result.teacherComment || result.feedback || '' : '',
    }),
  });
  const gradeList = sources.assignments
    .filter(d => visible(d, 'assignment'))
    .filter((d) => buoi >= 10 || !(workTime(d.dueDate) > cutoff))
    .map((d) => {
      const sub = sources.submissions.find(
        (s) => s.assignmentId === d.id && s.studentId === sid,
      );
      return row(d, 'BTVN', workScore(d, sub, 'assignment', Date.now(), sources.classroom?.attendanceRequired !== false), sub);
    });
  orderedExams(sources.exams.filter(d => visible(d, 'exam')))
    .slice(0, buoi <= 4 ? 1 : buoi <= 9 ? 2 : Infinity)
    .forEach((d) => {
      const result = sources.results.find(
        (r) => r.examId === d.id && r.studentId === sid,
      );
      gradeList.push(row(d, 'Bài thi', workScore(d, result, 'exam', Date.now(), sources.classroom?.attendanceRequired !== false && !sources.parentView), result));
    });
  const sub =
    buoi >= 10 && sources.capstone?.submissions.find((s) => s.isPublished === true && s.memberIds?.includes(sid));
  const alloc = sub?.memberAllocations?.find((a) => a.studentId === sid);
  const score = sub ? memberScore(sub, sid)
    : missingProjectScore(sources.capstone?.project, sources.capstone?.submissions || [], sid);
  // Store only the displayed rubric and this learner's allocation.
  const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] != null).map((k) => [k, obj[k]]));
  const capstoneData = sub
    ? {
        project: pick(sources.capstone.project, ['key', 'title', 'teacherRubric']),
        submission: {
          ...pick(sub, [
            'projectName',
            'teacherFeedback',
            'rubricScores',
            'teacherRubricDetails',
            'rubricFeedback',
            'linkCode',
            'linkDemo',
          ]),
          ...(sources.forReview && {groupScore: sources.capstone.project.type === 'GROUP' ? sub.teacherScoreTotal : null}),
          teacherScoreTotal: score,
          memberAllocations: alloc ? [{ studentId: sid, score }] : [],
        },
      }
    : null;
  return {
    dailyRecords,
    gradeList,
    capstoneData,
    finalSummary: calculateSummary(
      buoi,
      [attendanceSummary(dailyRecords, sources.classroom?.attendanceRequired !== false).score],
      gradeList,
      score,
      Boolean(sources.capstone?.project),
    ),
  };
}
export const convertGradeToGPA = (score10) => {
  if (typeof score10 !== 'number') return { letter: 'N/A', gpa4: 0, color: '#475569', bg: '#f1f5f9' };
  if (score10 >= 8.5) return { letter: 'A', gpa4: 4.0, color: '#10b981', bg: '#dcfce7' };
  if (score10 >= 7.0) return { letter: 'B', gpa4: 3.0, color: '#3b82f6', bg: '#eff6ff' };
  if (score10 >= 5.5) return { letter: 'C', gpa4: 2.0, color: '#f59e0b', bg: '#fef3c7' };
  if (score10 >= 4.0) return { letter: 'D', gpa4: 1.0, color: '#f97316', bg: '#ffedd5' };
  return { letter: 'F', gpa4: 0.0, color: '#ef4444', bg: '#fee2e2' };
};

// Keep the published summary authoritative. Older reports may contain only comments.
export function moduleGrade(final, attendance, assignments, exams, project, hasProject = project != null) {
  if (final) return Number(final.gpa10);
  return calculateSummary(12, [attendance], [
    ...assignments.map(score => ({type: 'BTVN', score})),
    ...exams.map(score => ({type: 'Bài thi', score})),
  ], project, hasProject).gpa10;
}
