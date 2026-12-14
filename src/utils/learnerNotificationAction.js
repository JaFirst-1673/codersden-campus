const hasId = value => typeof value === 'string' && value.trim() && !value.includes('/');
const workLink = (path, id) => hasId(id) ? `${path}?work=${encodeURIComponent(id)}` : path;

export function learnerNotificationAction(notification) {
    const { type, link } = notification;
    const assignmentId = notification.assignmentId || notification.relatedAssignmentId;
    const examId = notification.examId || notification.relatedExamId;
    const caseId = notification.caseDocId || notification.relatedCaseId;
    if (hasId(examId) || type === 'exam' || link === '/exams') {
        return { to: workLink('/exams', examId), label: type === 'grade' ? 'Xem điểm' : 'Xem bài thi' };
    }
    if (hasId(assignmentId) || type === 'assignment' || link === '/assignments') {
        return { to: workLink('/assignments', assignmentId), label: type === 'grade' ? 'Xem điểm' : 'Mở bài tập' };
    }
    if (type === 'grade' || link === '/gradebook') {
        return { to: '/gradebook', label: 'Xem sổ điểm' };
    }
    if (type === 'intervention' || type === 'student_request' || link === '/student-care' || link === '/interventions') {
        return {
            to: hasId(caseId) ? `/student-care?view=detail&caseId=${encodeURIComponent(caseId)}` : '/student-care',
            label: 'Xem phản hồi',
        };
    }
    if (type === 'capstone_allocation' || link === '/projects') return { to: '/projects', label: 'Xem đồ án' };
    if (type === 'report' || link === '/reports') return { to: '/reports', label: 'Xem báo cáo' };
    return null;
}
