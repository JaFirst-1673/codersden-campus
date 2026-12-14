import { isStudentExempt } from './studentPause';

export const ATTENDANCE_LABELS = {
    present: 'Có mặt', late: 'Đi trễ', absent: 'Vắng', with_permission: 'Nghỉ có phép', unmarked: 'Chưa điểm danh',
};

const fold = value => String(value ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const statusFromLabel = new Map([...Object.entries(ATTENDANCE_LABELS).map(([status, label]) => [fold(label), status]),
    ['tre', 'late'], ['co phep', 'with_permission'], ['vang co phep', 'with_permission']]);

export function attendanceStatus(value) {
    return Object.hasOwn(ATTENDANCE_LABELS, value) ? value : 'unmarked';
}

export function attendanceCoverage(classroom, lesson) {
    const students = classroom?.attendanceRequired === false ? [] : classroom?.studentIds || [];
    const statuses = students.filter(id => !isStudentExempt(classroom, id, lesson))
        .map(id => attendanceStatus(lesson.studentAttendance?.[id]));
    return statuses.reduce((coverage, status) => {
        coverage[status] += 1;
        return coverage;
    }, { present: 0, late: 0, absent: 0, with_permission: 0, unmarked: 0, total: statuses.length });
}

export function needsAttendanceReminder(classroom, lesson) {
    const { total, unmarked } = attendanceCoverage(classroom, lesson);
    return unmarked > 0 && total - unmarked <= 3;
}

const fields = { studentAttendance: 'Điểm danh', studentScores: 'Điểm số', studentEvaluations: 'Nhận xét' };
export const attendanceFieldLabel = field => fields[field];
export const attendanceFieldValue = (field, value) => field === 'studentAttendance' ? ATTENDANCE_LABELS[attendanceStatus(value)] : value ?? '—';

export function previewAttendanceImport(rows, students, lesson) {
    const eligible = new Map(students.filter(student => student.email).map(student => [String(student.email).trim().toLowerCase(), student]));
    const emailAt = row => String(row['Email (KHÔNG SỬA)'] || row.Email || '').trim().toLowerCase();
    const frequencies = new Map();
    rows.forEach(row => { const email = emailAt(row); frequencies.set(email, (frequencies.get(email) || 0) + 1); });
    const errors = [];
    const changes = [];
    rows.forEach((row, index) => {
        const email = emailAt(row);
        const student = eligible.get(email);
        const attendance = fold(row['Điểm danh (Chọn)'] ?? row['Điểm danh']);
        const status = statusFromLabel.get(attendance);
        const rawScore = String(row['Điểm số'] ?? '').trim();
        const score = Number(rawScore.replace(',', '.'));
        const note = String(row['Nhận xét'] ?? '');
        if (!email && !attendance && !rawScore && !note.trim()) return;
        const problem = !student ? 'Email không khớp học viên có thể điểm danh' : frequencies.get(email) > 1 ? 'Email bị lặp trong file'
            : attendance && !status ? 'Trạng thái điểm danh không hợp lệ'
                : rawScore && (!/^\d+(?:[.,]\d+)?$/.test(rawScore) || score > 10) ? 'Điểm phải từ 0 đến 10' : null;
        if (problem) { errors.push({ row: Number.isInteger(row.__rowNum__) ? row.__rowNum__ + 1 : index + 2, problem }); return; }
        const values = {};
        if (status) values.studentAttendance = status === 'unmarked' ? null : status;
        if (rawScore) values.studentScores = score;
        if (note.trim()) values.studentEvaluations = note;
        const fieldsChanged = Object.entries(values).flatMap(([field, after]) => {
            const before = lesson[field]?.[student.key] ?? null;
            return before === after ? [] : [{ field, before, after }];
        });
        if (fieldsChanged.length) changes.push({ studentId: student.key, name: student.displayName, fields: fieldsChanged });
    });
    return { changes, errors };
}

export function applyAttendanceChanges(lesson, changes) {
    const fields = {};
    for (const { studentId, fields: changesForStudent } of changes) {
        for (const { field, before, after } of changesForStudent) {
            if ((lesson[field]?.[studentId] ?? null) !== before) throw new Error('Điểm danh đã thay đổi. Hãy tải lại file để kiểm tra lại.');
            fields[field] ??= { ...lesson[field] };
            if (after === null) delete fields[field][studentId];
            else fields[field][studentId] = after;
        }
    }
    return fields;
}

