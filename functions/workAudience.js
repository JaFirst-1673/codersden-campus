function directStudentIds(work) {
  return work?.recipientIds?.length ? work.recipientIds : work?.recipientId ? [work.recipientId] : [];
}

function audienceOf(work, classroom) {
  const studentIds = directStudentIds(work);
  return studentIds.length ? { studentIds, teacherId: work.teacherId, className: 'Giao riêng' } : classroom;
}

function isWorkLearner(work, classroom, studentId) {
  return Boolean(studentId && (audienceOf(work, classroom)?.studentIds || []).includes(studentId));
}

async function syncWorkAudience(db, event, source, collection, workId, project) {
  const before = event.data?.before.data()?.recipientIds || [];
  const after = event.data?.after.data()?.recipientIds || [];
  await db.runTransaction(async tx => {
    const work = (await tx.get(db.doc(`${source}/${workId}`))).data();
    const current = new Set(work?.recipientIds || []);
    const shared = db.doc(`${collection}/${workId}`);
    if (work && (work.classId || work.recipientId || current.size)) tx.set(shared, project(work));
    else tx.delete(shared);
    for (const studentId of new Set([...before, ...after, ...current])) {
      const personal = db.doc(`learnerWork/${studentId}/${collection}/${workId}`);
      if (current.has(studentId)) tx.set(personal, { ...project(work), recipientId: studentId });
      else tx.delete(personal);
    }
  });
}

module.exports = { directStudentIds, audienceOf, isWorkLearner, syncWorkAudience };
