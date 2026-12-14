// Missing or null selection grants access to the assigned class roster.
function scopedClass(account, classroom) {
  const ids = Array.isArray(account.coordinatorStudentIds) ? new Set(account.coordinatorStudentIds) : null;
  return ids ? { ...classroom, studentIds: (classroom.studentIds || []).filter(id => ids.has(id)) } : classroom;
}
module.exports = { scopedClass };
