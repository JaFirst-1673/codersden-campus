const { isWorkLearner } = require('../workAudience');
const { HttpsError } = require('firebase-functions/v2/https');
function id(value, label = 'ID') {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(value)) throw new HttpsError('invalid-argument', `${label} không hợp lệ.`);
    return value;
}
function roles(user) {
    const value = user.roles?.length ? user.roles : user.role;
    return (Array.isArray(value) ? value : [value]).filter(v => typeof v === 'string');
}
function canMonitor(uid, user, exam, classroom) {
    const rs = roles(user);
    const assignment = exam.classId ? classroom : exam;
    return rs.includes('admin') || (rs.includes('teacher') &&
        [assignment?.teacherId, ...(assignment?.teacherIds || [])].includes(uid));
}
function canAttend(uid, user, exam, classroom) {
    return roles(user).includes('student') && isWorkLearner(exam, classroom, uid);
}
function reviewInput(data) {
    if (!['unreviewed', 'reviewed', 'allowed', 'check'].includes(data.review)) throw new HttpsError('invalid-argument', 'Trạng thái xem xét không hợp lệ.');
    if (typeof data.note !== 'string' || data.note.length > 2000) throw new HttpsError('invalid-argument', 'Ghi chú tối đa 2000 ký tự.');
    return { review: data.review, note: data.note };
}
module.exports = { id, roles, canMonitor, canAttend, reviewInput };
