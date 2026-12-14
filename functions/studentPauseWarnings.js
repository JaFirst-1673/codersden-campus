const { getFirestore } = require('firebase-admin/firestore');
const { onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { isStudentExempt, isClassClosed } = require('./studentPause');

const warningSource = {
  assignment: ['assignments', 'assignment'],
  lowAssignmentScore: ['assignments', 'assignment'],
  exam: ['exams', 'exam'],
  lowExamScore: ['exams', 'exam'],
  projectSubmission: ['capstone_projects', 'project'],
};

function leavePeriods(entry) {
  return JSON.stringify([entry?.leave || null, entry?.leaveHistory || []]);
}

async function syncStudentPauseWarnings(db, classRef, before, after, classPauseStudents = []) {
  const changedIds = [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])]
    .filter(id => leavePeriods(before?.[id]) !== leavePeriods(after?.[id]));
  for (const id of new Set([...changedIds, ...classPauseStudents])) {
    const cases = await db.collection('risk_cases').where('studentId', '==', id).get();
    for (const item of cases.docs) {
      if (item.data().classId !== classRef.id || item.data().caseType !== 'academic_warning') continue;
      const storedKind = item.data().source?.kind;
      if (storedKind !== 'attendance' && !changedIds.includes(id)) continue;
      if (storedKind !== 'attendance' && !Object.hasOwn(warningSource, storedKind)) continue;
      await db.runTransaction(async transaction => {
        const [caseSnapshot, classSnapshot] = await Promise.all([transaction.get(item.ref), transaction.get(classRef)]);
        const current = caseSnapshot.data();
        const classroom = classSnapshot.data();
        if (!current || !classroom || current.studentId !== id || current.classId !== classRef.id) return;
        const { kind, resourceId } = current.source || {};
        let exempt = false;
        if (kind === 'attendance') {
          const module = String(current.caseData?.module || '');
          if (!module) return;
          const sessions = await transaction.get(db.collection('lessons').where('classId', '==', classRef.id));
          const absences = sessions.docs.map(lesson => lesson.data()).filter(lesson => lesson.status === 'completed'
            && String(lesson.hocPhan) === module && lesson.studentAttendance?.[id] === 'absent');
          exempt = classroom.attendanceRequired === false || isClassClosed(classroom) || absences.some(lesson => isStudentExempt(classroom, id, lesson))
            && absences.filter(lesson => !isStudentExempt(classroom, id, lesson)).length < 3;
        } else if (Object.hasOwn(warningSource, kind) && typeof resourceId === 'string' && /^[\w-]{1,128}$/.test(resourceId)) {
          const [collection, type] = warningSource[kind];
          const snapshot = await transaction.get(db.collection(collection).doc(resourceId));
          const resource = snapshot.data();
          if (!resource || resource.classId !== classRef.id) return;
          exempt = isStudentExempt(classroom, id, resource, type);
        }
        if (exempt !== Boolean(current.leaveExempt)) transaction.update(item.ref, { leaveExempt: exempt });
      });
    }
  }
}

exports.syncStudentPauseWarnings = syncStudentPauseWarnings;
exports.recordStudentPauseWarnings = onDocumentUpdated({ document: 'classes/{classId}', retry: true }, event => {
  if (!event.data) return;
  const { before, after } = event.data;
  const previous = before.data();
  const current = after.data();
  const classPauseChanged = JSON.stringify(previous.attendancePause || null) !== JSON.stringify(current.attendancePause || null);
  const attendanceChanged = (previous.attendanceRequired === false) !== (current.attendanceRequired === false);
  return syncStudentPauseWarnings(getFirestore(), after.ref, previous.studentStatuses, current.studentStatuses,
    classPauseChanged || attendanceChanged ? [...(previous.studentIds || []), ...(current.studentIds || [])] : []);
});
