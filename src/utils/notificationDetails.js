import { learnerNotificationAction } from './learnerNotificationAction';

export const validNotificationId = value => typeof value === 'string' && value.trim() && !value.includes('/');
const text = value => typeof value === 'string' ? value.trim() : '';
const isCase = item => ['student_request', 'support_assignment', 'intervention'].includes(item.type)
    || Boolean(item.caseDocId || item.relatedCaseId) || ['/interventions', '/student-care'].includes(item.link);
const sourceType = kind => ['lowExamScore', 'exam'].includes(kind) ? 'exam'
    : ['lowAssignmentScore', 'assignment'].includes(kind) ? 'assignment' : '';

export function caseNotificationContext(item) {
    const data = item.caseData || {};
    return {
        studentName: text(item.studentName),
        className: text(item.className || data.className),
        caseCode: text(item.caseId),
        caseType: text(item.caseType),
        caseTopic: text(data.topic || data.subject || data.warningType),
        resourceType: sourceType(item.source?.kind),
        resourceTitle: text(data.resourceTitle),
    };
}

const profileMessages = new Map([
    ['Gửi ảnh mới', 'Học viên đã gửi ảnh đại diện mới.'],
    ['Xin xem lại ảnh', 'Học viên đề nghị giáo viên xem lại ảnh đã gửi.'],
    ['Gợi ý chụp lại', 'Hệ thống đã đề nghị học viên chụp lại ảnh đại diện.'],
    ['Cần duyệt ảnh', 'Ảnh đại diện cần được kiểm tra thủ công.'],
    ['AI đã duyệt ảnh', 'Ảnh đại diện đã được duyệt tự động.'],
    ['Hoàn tất hồ sơ', 'Học viên đã hoàn tất thông tin cá nhân.'],
    ['Cập nhật hồ sơ', 'Học viên đã cập nhật thông tin cá nhân.'],
]);

function profileStudentId(item) {
    return [item.profileId, item.studentId].find(validNotificationId);
}

// Resolve old notifications from the same live, role-filtered directory as the rest of Campus.
export function profileNotificationDetails(item, users, classes) {
    const id = profileStudentId(item);
    const student = id && users.find(user => user.key === id || user.uid === id);
    const names = id ? [...new Set(classes.filter(c => c.studentIds?.includes(id))
        .map(c => text(c.className)).filter(Boolean))] : [];
    const body = text(item.message || item.body);
    const title = text(item.title).replace(/^Ưu tiên · /, '');
    const summary = !body || body === 'Mở hồ sơ để xem chi tiết.'
        ? profileMessages.get(title) || 'Xem lịch sử trong hồ sơ học viên.'
        : ['Hoàn tất hồ sơ', 'Cập nhật hồ sơ'].includes(title) ? 'Thông tin thay đổi · ' + body : body;
    return {
        ...notificationDetails(item),
        studentName: text(student?.displayName || student?.name || item.studentName || item.context?.studentName)
            || 'Chưa có tên học viên',
        studentPhoto: student?.photoURL,
        className: names.join(' · ') || text(item.className || item.context?.className) || 'Chưa có thông tin lớp',
        profileSummary: summary,
        photoEvent: title.includes('ảnh') || title === 'Gợi ý chụp lại',
    };
}

export function notificationDetails(item, fallback = {}) {
    const context = item.context || {};
    const caseData = item.caseData || {};
    const caseId = validNotificationId(fallback.caseDocId) ? fallback.caseDocId : item.caseDocId;
    const assignmentId = item.assignmentId || item.relatedAssignmentId;
    const examId = item.examId || item.relatedExamId;
    const resourceType = context.resourceType || fallback.resourceType
        || (examId || item.type === 'exam' ? 'exam' : assignmentId || item.type === 'assignment' ? 'assignment' : '');
    const supportCase = isCase(item);
    const resourceTitle = text(context.resourceTitle || fallback.resourceTitle || caseData.resourceTitle
        || (resourceType === 'assignment' ? item.assignmentTitle : item.examTitle));
    const studentName = text(context.studentName || item.studentName || fallback.studentName || item.receiverName);
    return {
        supportCase, caseId, assignmentId, examId, resourceType, resourceTitle, studentName,
        studentPhoto: fallback.studentPhoto,
        className: text(context.className || item.className || fallback.className || caseData.className),
        caseCode: supportCase ? text(context.caseCode || fallback.caseCode || item.relatedCaseId || caseId) : '',
        caseType: text(context.caseType || item.caseType || fallback.caseType),
        caseTopic: text(context.caseTopic || fallback.caseTopic || caseData.topic || caseData.subject),
    };
}

export function notificationAction(item, details, learner) {
    if (item.type==="certificate") return {to:"/my-certificates",label:"Xem chứng chỉ"};
    if (item.type==='profile_result') return {to:'/profile',label:'Xem hồ sơ của em'};
    if (item.type==='profile_review' && !learner && profileStudentId(item))
        return {to:'/users?history='+encodeURIComponent(profileStudentId(item)),label:'Xem thay đổi'};
    if (details.supportCase) {
        const caseId = details.caseId || (learner ? item.relatedCaseId : '');
        if (learner) return {
            to: validNotificationId(caseId) ? `/student-care?view=detail&caseId=${encodeURIComponent(caseId)}` : '/student-care',
            label: 'Mở hồ sơ hỗ trợ',
        };
        return { to: validNotificationId(caseId) ? `/interventions/${encodeURIComponent(caseId)}` : '/interventions', label: 'Mở hồ sơ hỗ trợ' };
    }
    if (learner) return learnerNotificationAction(item);
    if (validNotificationId(details.examId)) return { to: `/exams?viewScore=${encodeURIComponent(details.examId)}`, label: 'Mở bài thi' };
    if (validNotificationId(details.assignmentId)) return { to: `/assignments?viewScore=${encodeURIComponent(details.assignmentId)}`, label: 'Mở bài tập' };
    return learnerNotificationAction(item);
}

export function notificationTime(value) {
    return value?.toMillis?.() ?? (typeof value?.seconds === 'number'
        ? value.seconds * 1000 : typeof value === 'number' ? value : Date.parse(value));
}

export function newUnreadNotifications(items, seen) {
    const next = seen ? items.filter(item => !item.isRead && !seen.has(item.key)) : [];
    const keys = seen || new Set();
    for (const item of items) keys.add(item.key);
    return { next, keys };
}
