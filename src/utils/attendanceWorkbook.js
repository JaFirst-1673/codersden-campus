import { ATTENDANCE_LABELS, previewAttendanceImport } from './attendanceImport';

const multiSheet = 'DiemDanhNhieuBuoi';
const multiVersion = 'campus-attendance-v2';
const emailColumn = 'Email (KHÔNG SỬA)';
const unavailable = '—';

const validation = {
    type: 'list', allowBlank: true, formulae: [`"${Object.values(ATTENDANCE_LABELS).join(',')}"`],
    errorStyle: 'stop', showErrorMessage: true, error: 'Chọn trạng thái từ danh sách.',
};

export function addAttendanceStatusList(sheet, range) {
    sheet.dataValidations.add(range, validation);
}

export function addMultiAttendanceSheet(workbook, classroom, lessons, students, eligible, lessonLabel) {
    const sheet = workbook.addWorksheet(multiSheet, { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }] });
    const labels = lessons.map(lessonLabel);
    const headers = labels.map((label, index) => labels.includes(label, index + 1) || labels.indexOf(label) !== index
        ? `${label} · ${lessons[index].startTime || 'Buổi học'} (${index + 1})` : label);
    sheet.columns = [{ width: 8 }, { width: 29 }, { width: 34 }, ...headers.map(() => ({ width: 26 }))];
    sheet.mergeCells('A1:C1');
    sheet.getCell('A1').value = `Điểm danh · ${classroom.className || classroom.name || 'Coder’s Den Campus'}`;
    sheet.getRow(1).height = 24;
    sheet.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FF173B76' } };
    sheet.mergeCells('A2:C2');
    sheet.getCell('A2').value = 'Chọn trạng thái theo từng buổi. Ô trống giữ nguyên. Dấu — là học viên không điểm danh buổi đó.';
    sheet.getCell('A2').alignment = { wrapText: true, vertical: 'middle' };
    sheet.getRow(2).height = 35;
    const headings = sheet.getRow(3);
    headings.values = ['STT', 'Họ và tên', emailColumn, ...headers];
    headings.height = 42;
    headings.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF183A70' } };
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.alignment = { wrapText: true, vertical: 'middle' };
    });
    const roster = students.filter(student => student.email && lessons.some(lesson => eligible(classroom, lesson, student.key)));
    roster.forEach((student, index) => {
        const row = sheet.addRow([index + 1, student.displayName, student.email]);
        lessons.forEach((lesson, column) => {
            const cell = row.getCell(column + 4);
            if (eligible(classroom, lesson, student.key)) {
                cell.dataValidation = validation;
                cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F6FF' } };
            } else {
                cell.value = unavailable;
                cell.font = { color: { argb: 'FF66758C' } };
            }
        });
    });
    const metadata = workbook.addWorksheet('ThongTin', { state: 'veryHidden' });
    metadata.addRow([classroom.key, multiVersion]);
    lessons.forEach((lesson, index) => metadata.addRow([headers[index], lesson.key, lesson.date]));
}

export function readAttendanceWorkbook(XLSX, workbook, classroom, lessons, selected, students, eligible) {
    const metadataSheet = workbook.Sheets.ThongTin;
    const metadata = metadataSheet ? XLSX.utils.sheet_to_json(metadataSheet, { header: 1 }) : [];
    const [classId, kind] = metadata[0] || [];
    if (kind !== multiVersion) {
        if (!selected) throw new Error('Hãy chọn buổi học tương ứng để nhập mẫu Excel một buổi.');
        if (metadata.length && (classId !== classroom.key || kind !== selected.key)) {
            throw new Error('File Excel thuộc lớp hoặc buổi học khác.');
        }
        if (workbook.Sheets[multiSheet]) throw new Error('File Excel nhiều buổi thiếu thông tin đối chiếu. Hãy tải lại mẫu.');
        const sheet = workbook.Sheets.DiemDanh || workbook.Sheets[workbook.SheetNames[0]];
        if (!sheet) throw new Error('File Excel không có bảng điểm danh.');
        const roster = students.filter(student => eligible(classroom, selected, student.key));
        return [{ lesson: selected, ...previewAttendanceImport(XLSX.utils.sheet_to_json(sheet), roster, selected) }];
    }

    if (classId !== classroom.key) throw new Error('File Excel thuộc lớp khác.');
    const sheet = workbook.Sheets[multiSheet];
    const mappings = metadata.slice(1);
    const fields = sheet && XLSX.utils.sheet_to_json(sheet, { header: 1, range: 2 })[0];
    if (!fields || !mappings.length || fields.filter(field => field === emailColumn).length !== 1) {
        throw new Error('File Excel thiếu hoặc trùng cột điểm danh hay email.');
    }
    const mappedHeaders = new Set(['STT', 'Họ và tên', emailColumn, ...mappings.map(([heading]) => heading)]);
    if (fields.some(field => field && !mappedHeaders.has(field))) {
        throw new Error('File Excel có cột không thuộc mẫu đã tải. Hãy chọn các buổi trên Campus rồi tải lại mẫu.');
    }

    const byId = new Map(lessons.map(lesson => [lesson.key, lesson]));
    const rows = XLSX.utils.sheet_to_json(sheet, { range: 2 });
    const used = new Set();
    return mappings.map(([heading, id, date]) => {
        const lesson = byId.get(id);
        if (!lesson || lesson.date !== date || used.has(id) || fields.filter(field => field === heading).length !== 1) {
            throw new Error('Buổi học hoặc tiêu đề cột đã thay đổi. Hãy tải lại mẫu Excel từ bảng điểm danh của lớp.');
        }
        used.add(id);
        const entries = rows.flatMap(row => {
            const mark = row[heading];
            if (mark == null || String(mark).trim() === '' || mark === unavailable) return [];
            return [{ Email: row[emailColumn], 'Điểm danh': mark, __rowNum__: row.__rowNum__ }];
        });
        const roster = students.filter(student => eligible(classroom, lesson, student.key));
        return { lesson, ...previewAttendanceImport(entries, roster, lesson) };
    });
}
