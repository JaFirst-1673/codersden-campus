import { getClassById } from './classService';
import { collection, query, where, getDocsFromServer } from 'firebase/firestore';
import { db } from '../../firebaseConfig';
import { attendanceSummary } from '../../utils/gradebookScores';
import { gradeSnapshot, savedGrade } from '../../utils/reportGrades';

async function rows(table, ...filters) {
  const snap = await getDocsFromServer(query(collection(db, table), ...filters));
  return snap.docs.map((d) => ({ ...d.data(), id: d.id, key: d.id }));
}

export async function loadGradeSources(lesson) {
  const cls = where('classId', '==', lesson.classId);
  const hp = where('hocPhan', '==', lesson.hocPhan);
  const [assignments, exams, submissions, projects, classroom] = await Promise.all([
    rows('assignments', cls, hp),
    rows('exams', cls, hp),
    rows('submissions', cls),
    lesson.buoi >= 10 ? rows('capstone_projects', cls, hp) : [],
    getClassById(lesson.classId),
  ]);
  const project = projects[0];
  const [results, entries] = await Promise.all([
    Promise.all(exams.map((e) => rows('examResults', where('examId', '==', e.id)))),
    project ? rows('capstone_submissions', where('projectId', '==', project.id)) : [],
  ]);
  return {
    classroom,
    assignments,
    exams,
    submissions,
    results: results.flat(),
    capstone: project ? { project, submissions: entries } : null,
  };
}

export async function publicationGrades(lesson, sid) {
  const existing = lesson.periodicStudentReports?.[sid];
  if (savedGrade(existing) || (existing?.gradeSnapshot && existing?.finalSummary?.version === 1))
    return { finalSummary: existing.finalSummary, gradeSnapshot: existing.gradeSnapshot ?? null };
  const [lessons, sources] = await Promise.all([
    rows(
      'lessons',
      where('classId', '==', lesson.classId),
      where('hocPhan', '==', lesson.hocPhan),
      where('status', '==', 'completed'),
    ),
    loadGradeSources(lesson),
  ]);
  const { finalSummary, ...snapshot } = gradeSnapshot(lesson, sid, lessons, sources);
  if (sources.classroom?.attendanceRequired !== false && finalSummary.daily == null) {
    const { missing } = attendanceSummary(snapshot.dailyRecords);
    if (missing) throw new Error(`Chưa đủ điểm chuyên cần. Còn ${missing} buổi chưa điểm danh. Hãy bổ sung trước khi ký phát hành.`);
  }
  if (lesson.buoi >= 10 && finalSummary.gpa10 == null)
    throw new Error('Chưa đủ điểm chuyên cần, bài tập, bài thi hoặc đồ án. Chưa thể chốt điểm cuối học phần.');
  return { finalSummary, gradeSnapshot: snapshot };
}
