const text = value => typeof value === 'string' ? value.trim().slice(0, 240) : '';
const isId = value => typeof value === 'string' && value.length && !value.includes('/');

async function read(db, collection, id) {
  return isId(id) ? (await db.collection(collection).doc(id).get()).data() : undefined;
}

async function workNotificationContext(db, { studentId, studentName, kind, workId, work, classId, classroom }) {
  const resource = work || await read(db, kind === 'exam' ? 'exams' : 'assignments', workId);
  const resolvedClassId = resource?.classId || classId;
  const [student, resolvedClass] = await Promise.all([
    studentName ? null : read(db, 'users', studentId),
    classroom || read(db, 'classes', resolvedClassId),
  ]);
  return {
    studentName: text(studentName || student?.displayName || student?.name),
    className: text(resolvedClass?.className || resolvedClass?.name),
    resourceType: kind,
    resourceTitle: text(resource?.title),
  };
}

function supportNotificationContext(item, studentName = '') {
  const data = item.caseData || {};
  const kind = item.source?.kind;
  const resourceType = ['assignment', 'lowAssignmentScore'].includes(kind) ? 'assignment'
    : ['exam', 'lowExamScore'].includes(kind) ? 'exam' : '';
  return {
    studentName: text(item.studentName || studentName),
    className: text(item.className || data.className),
    caseCode: text(item.caseId),
    caseType: text(item.caseType),
    caseTopic: text(data.topic || data.subject || data.warningType),
    resourceType,
    resourceTitle: text(data.resourceTitle),
  };
}

module.exports = { workNotificationContext, supportNotificationContext, read };
