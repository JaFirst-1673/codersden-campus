/* ─────────────────────────────────────────────────────────────────────────────
   File: src/utils/studentStatus.js
   Trạng thái học viên theo TỪNG LỚP — 1 học sinh có thể "Bảo lưu" ở lớp này
   nhưng vẫn "Đang học" ở lớp khác. Lưu trên chính document lớp:
     classes/{classId}.studentStatuses = {
       [studentId]: { status: 'active' | 'paused' | 'withdrawn', reason, updatedAt, updatedBy, updatedByName }
     }
   Không có entry cho 1 học sinh → mặc định 'active' (đang học bình thường).
   Dùng chung cho: ClassManagementPage (nơi đổi trạng thái) và LessonsPage,
   AssignmentPage, ExamManagementPage, CapstoneProjectPage, GradebookPage,
   ReportManagementPage (nơi tự động ẩn học sinh bảo lưu/nghỉ).
────────────────────────────────────────────────────────────────────────────── */

import { isBeforeStudentEnrollment, isStudentEligible, isStudentOnLeave, studentPauseDate } from './studentPause';

export const STUDENT_STATUS_META = {
    active:    { label: 'Đang học',  color: '#166534', bg: '#dcfce7', border: '#bbf7d0' },
    paused:    { label: 'Bảo lưu',   color: '#92400e', bg: '#fef3c7', border: '#fde68a' },
    withdrawn: { label: 'Nghỉ học',  color: '#991b1b', bg: '#fee2e2', border: '#fecaca' },
};

// Trạng thái của 1 học sinh trong 1 lớp cụ thể (mặc định 'active' nếu chưa có entry)
export const getStudentStatusInClass = (classData, studentId) => {
    const entry = classData?.studentStatuses?.[studentId];
    if (entry?.status === 'paused' && entry.leave?.date > studentPauseDate(Date.now())) return 'active';
    return entry?.status || 'active';
};

export const isStudentActiveInClass = (classData, studentId) =>
    getStudentStatusInClass(classData, studentId) === 'active';

// Lọc 1 mảng studentIds của lớp, chỉ giữ lại HS đang học (trừ khi includeInactive=true)
export const filterActiveStudentIds = (classData, studentIds, includeInactive = false, activity, type) => {
    if (includeInactive && !activity) return studentIds || [];
    return (studentIds || []).filter(id => {
        if (!activity) return isStudentActiveInClass(classData, id);
        if (!includeInactive) return isStudentEligible(classData, id, activity, type);
        if (isBeforeStudentEnrollment(classData, id, activity, type)) return false;
        const status = classData?.studentStatuses?.[id];
        return (!status?.leave && !status?.leaveHistory) || !isStudentOnLeave(classData, id, activity, type);
    });
};

// Lọc 1 mảng user objects (đã có .key = studentId) theo trạng thái trong lớp
export const filterActiveStudents = (classData, students, includeInactive = false) => {
    if (includeInactive) return students || [];
    return (students || []).filter(s => isStudentActiveInClass(classData, s.key));
};

// For a partial module, keep the learner but exempt the earlier sessions individually.
export function enrolledDuring(classroom, id, lessons) {
    return !lessons.length || lessons.some(lesson => !isBeforeStudentEnrollment(classroom, id, lesson));
}
