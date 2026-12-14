import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { addMultiAttendanceSheet, readAttendanceWorkbook } from './attendanceWorkbook';
import { applyAttendanceChanges } from './attendanceImport';

const classroom = { key: 'room', className: 'Python' };
const lessons = [
    { key: 'first', date: '2026-12-01', studentAttendance: { a: 'present', b: 'absent' } },
    { key: 'second', date: '2026-12-08', studentAttendance: { a: 'present' } },
];
const students = [
    { key: 'a', displayName: 'An', email: 'a@example.test' },
    { key: 'b', displayName: 'Bình', email: 'b@example.test' },
];
const eligible = (_, lesson, student) => lesson.key !== 'second' || student !== 'b';

test('builds a multi-date workbook with actual Excel dropdowns and imports only edited attendance cells', async () => {
    const workbook = new ExcelJS.Workbook();
    addMultiAttendanceSheet(workbook, classroom, lessons, students, eligible, lesson => lesson.date);
    const sheet = workbook.getWorksheet('DiemDanhNhieuBuoi');
    sheet.getCell('D4').value = 'Nghỉ có phép';
    sheet.getCell('E4').value = 'Chưa điểm danh';
    const bytes = await workbook.xlsx.writeBuffer();
    const reopened = new ExcelJS.Workbook();
    await reopened.xlsx.load(bytes);
    expect(reopened.getWorksheet('DiemDanhNhieuBuoi').getCell('D4').dataValidation.formulae[0]).toContain('Có mặt,Đi trễ,Vắng,Nghỉ có phép,Chưa điểm danh');
    expect(reopened.getWorksheet('DiemDanhNhieuBuoi').getCell('E5').value).toBe('—');
    expect(reopened.getWorksheet('ThongTin').state).toBe('veryHidden');

    const parsed = XLSX.read(bytes, { type: 'array' });
    const batches = readAttendanceWorkbook(XLSX, parsed, classroom, lessons, null, students, eligible);
    expect(batches.map(({ lesson, changes }) => applyAttendanceChanges(lesson, changes).studentAttendance)).toEqual([
        { a: 'with_permission', b: 'absent' }, {},
    ]);
    expect(batches.every(batch => !batch.errors.length)).toBe(true);
    expect(() => readAttendanceWorkbook(XLSX, parsed, { key: 'other' }, lessons, null, students, eligible)).toThrow('lớp khác');
    expect(() => readAttendanceWorkbook(XLSX, parsed, classroom, [lessons[0]], null, students, eligible)).toThrow('Buổi học');
});

test('still reads a one-lesson workbook with grades and notes', () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
        ['Email', 'Điểm danh', 'Điểm số', 'Nhận xét'], ['a@example.test', 'Đi trễ', 9, 'Đã nộp bài'],
    ]), 'DiemDanh');
    const [batch] = readAttendanceWorkbook(XLSX, workbook, classroom, lessons, lessons[0], students, eligible);
    expect(applyAttendanceChanges(batch.lesson, batch.changes)).toEqual({
        studentAttendance: { a: 'late', b: 'absent' }, studentScores: { a: 9 }, studentEvaluations: { a: 'Đã nộp bài' },
    });
});
