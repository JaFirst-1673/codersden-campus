const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id, roles } = require('./proctoring/policy');

const showcaseFields = [
  'projectId', 'projectName', 'title', 'summary', 'description', 'problemStatement', 'solution',
  'techTags', 'teamRoles', 'memberIds', 'linkDemo', 'linkCode', 'thumbnailUrl', 'submittedAt',
  'submissionDate', 'votes', 'voteCount',
];
const memberFields = ['zipFileUrl', 'zipFileName', 'link', 'links', 'submissionLink', 'files',
  'videoUrl', 'driveLink', 'githubLink', 'demoLink', 'notes', 'fileUrl', 'fileName', 'projectLink',
  'repoUrl', 'demoUrl', 'submissionText'];
const gradeFields = ['teacherScoreTotal', 'score', 'teacherFeedback', 'rubricScores', 'rubricFeedback',
  'gradedAt', 'isPublished', 'publishedAt', 'parentScoreAvg'];
const pick = (row, keys) => Object.fromEntries(keys.filter(key => Object.hasOwn(row, key)).map(key => [key, row[key]]));

function learnerSubmission(document, learnerId) {
  const row = document.data();
  const result = { ...pick(row, showcaseFields), key: document.id };
  if (!row.memberIds?.includes(learnerId)) return result;
  Object.assign(result, pick(row, memberFields));
  if (row.isPublished === true) {
    Object.assign(result, pick(row, gradeFields));
    result.memberAllocations = (row.memberAllocations || []).filter(item => item.studentId === learnerId);
  }
  return result;
}

exports.listLearnerCapstoneSubmissions = onCall({ enforceAppCheck: true }, async request => {
  const { db, uid, user } = await requireAccount(request, ['student', 'parent']);
  const learnerId = roles(user).includes('student') ? uid : id(user.studentId);
  if (request.data?.projectId !== undefined) {
    const projectId = id(request.data.projectId);
    const project = (await db.doc(`capstone_projects/${projectId}`).get()).data();
    const classroom = project?.classId && (await db.doc(`classes/${id(project.classId)}`).get()).data();
    if (!classroom?.studentIds?.includes(learnerId)) {
      throw new HttpsError('permission-denied', 'Bạn không thuộc lớp của đồ án này.');
    }
    const result = await db.collection('capstone_submissions').where('projectId', '==', projectId).get();
    return result.docs.map(document => learnerSubmission(document, learnerId));
  }

  // Portfolio reads only the learner's own submissions. Confirm the associated class still grants access.
  const result = await db.collection('capstone_submissions').where('memberIds', 'array-contains', learnerId).get();
  const projects = await Promise.all([...new Set(result.docs.map(doc => doc.data().projectId))]
    .filter(projectId => typeof projectId === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(projectId))
    .map(async projectId => {
      const project = (await db.doc(`capstone_projects/${projectId}`).get()).data();
      return [projectId, project?.classId];
    }));
  const classrooms = await Promise.all([...new Set(projects.map(([, classId]) => classId).filter(Boolean))]
    .map(async classId => {
      const classroom = (await db.doc(`classes/${id(classId)}`).get()).data();
      return [classId, classroom?.studentIds?.includes(learnerId)];
    }));
  const memberships = new Map(classrooms);
  const available = new Set(projects.filter(([, classId]) => memberships.get(classId)).map(([projectId]) => projectId));
  return result.docs.filter(document => available.has(document.data().projectId))
    .map(document => learnerSubmission(document, learnerId));
});
