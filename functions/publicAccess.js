const { reportLesson, reportClass, isMember } = require('./reportPrivacy');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { id } = require('./proctoring/policy');
const { requireAccount } = require('./access');

const pick = (data, fields) => Object.fromEntries(fields.filter(field => data[field] !== undefined).map(field => [field, data[field]]));
const rows = (value, fields) => Array.isArray(value) ? value.map(row => pick(row || {}, fields)) : [];

function publicCv(cv) {
  if (!cv || !Array.isArray(cv.sections)) return undefined;
  const builtIns = new Set(['projects', 'results', 'technologies']);
  const seen = new Set();
  const sections = [];
  for (const section of cv.sections.slice(0, 15)) {
    const key = section?.id;
    if (typeof key !== 'string' || seen.has(key) ||
        (!builtIns.has(key) && !/^[a-f0-9-]{36}$/.test(key))) continue;
    seen.add(key);
    const hidden = section.hidden === true;
    if (builtIns.has(key)) sections.push({ id: key, hidden });
    else if (!hidden && typeof section.title === 'string' && typeof section.body === 'string') {
      sections.push({ id: key, title: section.title.slice(0, 70), body: section.body.slice(0, 1800) });
    }
  }
  const fields = { headline: 100, bio: 1200, githubUrl: 400, linkedinUrl: 400 };
  return { sections, ...Object.fromEntries(Object.entries(fields)
    .filter(([key]) => typeof cv[key] === 'string').map(([key, limit]) => [key, cv[key].slice(0, limit)])) };
}

async function publishedReportContext(db, report) {
  if (!report?.classInfo || report.published === false || !report.lessonId || !report.classId || !report.studentId ||
      (report.type || (report.studentInfo ? 'student_report' : '')) !== 'student_report') return null;
  const [live, classroom] = await Promise.all([
    reportLesson(db, report.lessonId, report.studentId),
    reportClass(db, report.classId),
  ]);
  if (live?.classId !== report.classId ||
      !isMember(classroom?.studentIds, report.studentId) ||
      live.periodicStudentReports?.[report.studentId]?.isPublished !== true) return null;
  const current = live.periodicStudentReports[report.studentId];
  const version = report.publicationVersion ?? report.periodicReport?.publicationVersion;
  if (version != null) {
    if (version !== current.publicationVersion) return null;
  } else {
    // Earlier mail links stored the creation time but no publication ID.
    const issued = current.lastUpdated?.toMillis?.();
    const created = report.createdAt?.toMillis?.() ?? Date.parse(report.createdAt);
    if (issued != null ? !(created >= issued) : current.publicationVersion != null) return null;
  }
  return live;
}

async function publishedCapstone(db, report, lesson) {
  const context = report.capstoneData;
  const projectId = context?.project?.key || context?.project?.id;
  if (projectId) {
    const project = (await db.doc(`capstone_projects/${id(projectId)}`).get()).data();
    if (project?.classId !== report.classId || project.hocPhan !== lesson.hocPhan) return null;
    return publishedSubmission(db, projectId, project, report);
  }
  const projects = await db.collection('capstone_projects').where('classId', '==', report.classId)
    .where('hocPhan', '==', lesson.hocPhan).limit(2).get();
  if (projects.size !== 1) return null;
  const project = projects.docs[0];
  return publishedSubmission(db, project.id, project.data(), report);
}

async function publishedSubmission(db, projectId, project, report) {
  const { studentId } = report;
  const submissionKey = report.capstoneData?.submission?.key;
  if (submissionKey != null && submissionKey !== '') {
    if (typeof submissionKey !== 'string' || submissionKey.includes('/') || ['.', '..'].includes(submissionKey)) return null;
    const submission = (await db.collection('capstone_submissions').doc(submissionKey).get()).data();
    if (submission?.projectId !== projectId || submission.isPublished !== true ||
        !isMember(submission.memberIds, studentId)) return null;
    return { project, submission };
  }
  // Legacy shares without a submission ID must resolve to one published submission.
  const entries = await db.collection('capstone_submissions').where('projectId', '==', projectId).get();
  const matches = entries.docs.map(doc => doc.data()).filter(row =>
    row.isPublished === true && isMember(row.memberIds, studentId));
  return matches.length === 1 ? { project, submission: matches[0] } : null;
}

exports.readSharedReport = onCall(async request => {
  const code = id(request.data?.code, 'Mã báo cáo');
  const db = getFirestore();
  const report = (await db.collection('student_public_reports').doc(code).get()).data();
  const lesson = await publishedReportContext(db, report);
  if (!lesson) return null;
  const result = {
    ...pick(report, ['overviewText','totalStudents','createdAt']),
    type: 'student_report',
    classInfo: pick(report.classInfo, ['className','subjectName','teacherName','hocPhan','buoi','attendanceRequired']),
  };
  const studentId = report.studentId;
  const needsCapstone = report.capstoneData || (report.finalSummary?.weights?.cap > 0 && report.finalSummary.capstone != null)
    || (report.attachedGrades || report.gradeList || []).some(grade => grade?.type === 'Đồ án');
  const capstone = needsCapstone ? await publishedCapstone(db, report, lesson) : null;
  if (capstone) {
    const { submission } = capstone;
    result.capstoneData = {
      project: {
        ...pick(capstone.project || {}, ['title']),
        teacherRubric: (capstone.project?.teacherRubric || []).map(category => ({
          category: category.category, items: rows(category.items, ['criteria','maxPoints']),
        })),
      },
      submission: {
        ...pick(submission, ['projectName','teacherScoreTotal','teacherFeedback','rubricScores','demoLink','linkDemo','fileLinkAnswer','sourceCode','linkSource','githubLink']),
        rubricFeedback: Object.fromEntries(Object.entries(submission.rubricFeedback || {})
          .filter(([key, text]) => /^\d+_\d+$/.test(key) && typeof text === 'string')),
        ...(capstone.project.type === 'GROUP' ? { groupScore: submission.teacherScoreTotal ?? null } : {}),
      },
      personalScore: report.finalSummary?.version === 1 ? report.finalSummary.capstone : submission.memberAllocations?.find(row => row.studentId === studentId)?.score ?? null,
    };
  }
  result.studentInfo = { name: report.studentInfo?.name || report.studentInfo?.displayName || 'Học viên' };
  result.stats = pick(report.stats || {}, ['attendanceRate','absentCount','totalCount']);
  result.dailyRecords = rows(report.dailyRecords, ['buoi','date','attendance','score','evaluation']);
  result.attachedGrades = rows(report.attachedGrades || report.gradeList, ['title','type','dueDate','score']);
  if (!capstone) result.attachedGrades = result.attachedGrades.filter(grade => grade.type !== 'Đồ án');
  result.reportData = {
    ...pick(report.reportData || report.periodicReport || {}, ['kienThucDaHoc', 'kienThucSapHoc']),
    reviewContent: report.reportData?.reviewContent || report.periodicReport?.reviewContent || '',
  };
  if (report.finalSummary?.weights) {
    result.finalSummary = {
      ...pick(report.finalSummary, ['stage','daily','avgAsm','avgExam','exam1','exam2']),
      ...((!needsCapstone || capstone) && pick(report.finalSummary, ['capstone','gpa10','gpa4','letter','color','bg'])),
      weights: pick(report.finalSummary.weights, ['daily','asm','examTotal','exam1','exam2','cap']),
    };
  }
  return result;
});

async function publicPortfolioProjects(db, uid, portfolio) {
  const items = rows(portfolio.projects, ['projectId','hocPhan','title','projectName','score','linkDemo','linkCode','summary','solution','feedback']);
  const published = items.some(item => item.score != null || item.feedback)
    ? (await db.collection('capstone_submissions').where('memberIds', 'array-contains', uid)
        .select('projectId', 'projectName', 'isPublished', 'teacherScoreTotal', 'teacherFeedback').get()).docs
        .map(doc => doc.data()).filter(row => row.isPublished === true && /^[A-Za-z0-9_-]{1,160}$/.test(row.projectId || ''))
    : [];
  const ids = [...new Set(published.map(row => row.projectId))];
  const definitions = ids.length ? await db.getAll(...ids.map(projectId => db.doc(`capstone_projects/${projectId}`))) : [];
  const projects = new Map(definitions.filter(doc => doc.exists).map(doc => [doc.id, doc.data()]));
  const visible = items.map(({ projectId, score, feedback, ...item }) => {
    const matches = published.filter(row => {
      const project = projects.get(row.projectId);
      return project && row.projectName === item.projectName && Number(project.hocPhan) === Number(item.hocPhan)
        && (projectId ? row.projectId === projectId : project.title === item.title);
    });
    const grade = matches.length === 1 ? matches[0] : null;
    return {
      ...item,
      ...(Number.isFinite(score) && score === grade?.teacherScoreTotal && { score }),
      ...(typeof feedback === 'string' && feedback && feedback === grade?.teacherFeedback && { feedback }),
    };
  });
  const scores = visible.map(item => item.score).filter(value => Number.isFinite(value) && value >= 0 && value <= 10);
  return {
    stats: {
      ...pick(portfolio.stats || {}, ['totalProjects','phasesCompleted']),
      avgScore: scores.length ? (scores.reduce((sum, value) => sum + value, 0) / scores.length).toFixed(1) : '—',
    },
    projects: visible,
  };
}

exports.readPublicPortfolio = onCall(async request => {
  const uid = id(request.data?.studentId, 'Học viên');
  const db = getFirestore();
  const portfolio = (await db.collection('student_portfolios').doc(uid).get()).data();
  if (!portfolio) return null;
  const previouslyPublished = !Object.hasOwn(portfolio, 'published') &&
    typeof portfolio.publishedAt === 'string' && Number.isFinite(Date.parse(portfolio.publishedAt));
  if (portfolio.published !== true && !previouslyPublished) return null;
  const awards = (await db.collection('certificates').where('studentId','==',uid).select('status','showPortfolio','courseName','moduleName').get()).docs
    .filter(x=>x.data().status==='active' && x.data().showPortfolio===true)
    .map(x=>({code:x.id,name:x.data().courseName||x.data().moduleName||'Coder’s Den'}));
  const cv = publicCv(portfolio.cv);
  const hidden = new Set(cv?.sections.filter(section => section.hidden).map(section => section.id));
  return {
    ...(awards.length ? {awards} : {}),
    ...pick(portfolio, ['displayName','publishedAt']),
    ...(portfolio.photoURL && { photoURL: await require('./profileImageAccess').portfolioPhoto(uid, portfolio.photoURL).catch(() => undefined) }),
    ...(cv ? { cv } : pick(portfolio, ['bio','githubUrl','linkedinUrl'])),
    ...(!hidden.has('results') && pick(portfolio, ['gpaByHP'])),
    ...(!hidden.has('technologies') && pick(portfolio, ['techStack'])),
    ...(!hidden.has('projects') && await publicPortfolioProjects(db, uid, portfolio)),
  };
});

exports.verifyCertificate = onCall(async request => {
  const code = id(request.data?.code, 'Mã chứng chỉ');
  const certificate = (await getFirestore().collection('certificates').doc(code).get()).data();
  if (!certificate) return null;
  if (certificate.status !== 'active') return { status: certificate.status, certCode: code };
  if (certificate.awardVersion) {
    const name=certificate.studentName||'';
    return {...pick(certificate,['status','type','category','customTitle','courseName','moduleNumber','moduleName','hocPhan','completedAt','issuedAt','skills']),
      certCode:code,issuer:certificate.design?.issuer||'Coder’s Den',
      studentName:certificate.design?.publicName ? name : name.trim().split(/\s+/).map(x=>x[0]+'.').join(' ')};
  }
  return pick({ ...certificate, certCode: code }, ['status','certCode','type','studentName','courseName','moduleNumber','moduleName','hocPhan','completedAt','issuedAt']);
});

function canVote(project) {
  return project.status !== 'completed' && project.gradingModes?.includes('voting');
}

exports.publicProjectVoting = onCall({ enforceAppCheck: true }, async request => {
  const db = getFirestore();
  const action = request.data?.action;
  if (action === 'list') {
    const classId = id(request.data?.classId, 'Lớp');
    const hocPhan = request.data?.hocPhan;
    if (!Number.isInteger(hocPhan) || hocPhan < 1 || hocPhan > 30) {
      throw new HttpsError('invalid-argument', 'Học phần không hợp lệ.');
    }
    const projects = await db.collection('capstone_projects').where('classId','==',classId).where('hocPhan','==',hocPhan).get();
    const project = projects.docs.find(doc => doc.data().publicVotingEnabled === true && canVote(doc.data()));
    if (!project) return { project: null, submissions: [] };
    const submissions = await db.collection('capstone_submissions').where('projectId','==',project.id).get();
    return {
      project: { key: project.id, ...pick(project.data(), ['title','description']) },
      submissions: submissions.docs.map(doc => ({
        key: doc.id, ...pick(doc.data(), ['projectName','summary','description','linkDemo','linkCode']),
        voteCount: (doc.data().votes || 0) + (doc.data().voteCount || 0),
      })),
    };
  }
  if (action !== 'vote') throw new HttpsError('invalid-argument', 'Thao tác bình chọn không hợp lệ.');
  const projectId = id(request.data?.projectId, 'Đồ án');
  const submissionId = id(request.data?.submissionId, 'Bài nộp');
  const active = request.data?.active !== false;
  const { uid } = await requireAccount(request, ['student']);
  return db.runTransaction(async transaction => {
    const projectRef = db.collection('capstone_projects').doc(projectId);
    const submissionRef = db.collection('capstone_submissions').doc(submissionId);
    const voteRef = submissionRef.collection('votes').doc(uid);
    const [projectSnap, submissionSnap, vote] = await Promise.all([projectRef, submissionRef, voteRef].map(ref => transaction.get(ref)));
    const project = projectSnap.data();
    const submission = submissionSnap.data();
    if (!project || !submission || submission.projectId !== projectId || !canVote(project)) {
      throw new HttpsError('failed-precondition', 'Phiên bình chọn đã đóng hoặc bài nộp không hợp lệ.');
    }
    const classroom = (await transaction.get(db.collection('classes').doc(id(project.classId)))).data();
    if (!(classroom?.studentIds || []).includes(uid) || (submission.memberIds || []).includes(uid)) {
      throw new HttpsError('permission-denied', 'Bạn không có quyền bình chọn bài nộp này.');
    }
    const count = Number(submission.votes || 0);
    if (vote.exists === active) return { active, voteCount: count + Number(submission.voteCount || 0) };
    if (active) transaction.create(voteRef, { createdAt: FieldValue.serverTimestamp() });
    else transaction.delete(voteRef);
    const next = Math.max(0, count + (active ? 1 : -1));
    transaction.update(submissionRef, { votes: next });
    return { active, voteCount: next + Number(submission.voteCount || 0) };
  });
});
