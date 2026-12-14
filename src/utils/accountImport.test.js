import * as XLSX from 'xlsx';
import { accountEnrollment, createAccountWorkbook, readAccountWorkbook } from './accountImport';

const classes = [{ key: 'class-1', className: 'Lớp Chuyên Tin' }];
const write = workbook => XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });

test('round-trips the template, Excel dates, and phone numbers with leading zeroes', async () => {
  const workbook = await createAccountWorkbook(classes);
  const sheet = workbook.getWorksheet('Danh sách');
  expect(sheet.getCell('A2').value).toBe('[MẪU] Nguyễn Văn An');
  expect(sheet.getCell('C2').value).toBe('Học sinh');
  expect(sheet.getCell('D2').numFmt).toBe('dd/mm/yyyy');
  expect(sheet.getCell('E2').value).toBe('0900000000');
  expect(readAccountWorkbook(await workbook.xlsx.writeBuffer())).toEqual([]);
  sheet.getRow(3).values = ['Học viên mẫu', 'personal@example.test', 'Học sinh', 40872,
    '0912345678', 'THCS Mẫu', 'Lớp Chuyên Tin', new Date(Date.UTC(2026, 11, 10))];
  sheet.getRow(5).values = ['Học viên tiếp theo', 'second@example.test', '', '25/11/2011', 912345670, 'THCS Mẫu', 'Lớp Chuyên Tin'];
  sheet.getCell('E5').numFmt = '0000000000';
  const rows = readAccountWorkbook(await workbook.xlsx.writeBuffer());
  expect(rows.map(row => row.row)).toEqual([3, 5]);
  expect(accountEnrollment(rows[0], classes)).toEqual({
    displayName: 'Học viên mẫu', personalEmail: 'personal@example.test', roles: ['student'],
    studentProfile: { birthDate: '2011-11-25', phoneNumber: '0912345678', schoolName: 'THCS Mẫu' },
    studentClassId: 'class-1', studentClassName: 'Lớp Chuyên Tin', studentEnrollmentDate: '2026-12-10',
  });
  expect(accountEnrollment(rows[1], classes).studentProfile.phoneNumber).toBe('0912345670');
});

test('exports native Excel dropdowns using the current unique class names', async () => {
  const extraNames = Array.from({ length: 20 }, (_, i) => `Lớp luyện chuyên Tin số ${i + 1}, nhóm A`);
  const workbook = await createAccountWorkbook([
    ...classes, ...extraNames.map(className => ({ className })),
    { className: 'Lớp trùng' }, { className: 'Lớp trùng' },
  ]);
  const { default: ExcelJS } = await import('exceljs');
  const reopened = new ExcelJS.Workbook();
  await reopened.xlsx.load(await workbook.xlsx.writeBuffer());
  const sheet = reopened.getWorksheet('Danh sách');
  expect(sheet.getCell('C3').dataValidation.formulae).toEqual(['"Học sinh,Phụ huynh"']);
  expect(sheet.getCell('G501').dataValidation.formulae).toEqual(['DanhSachLop']);
  expect(reopened.definedNames.getRanges('DanhSachLop').ranges).toEqual(["'Danh sách lớp'!$A$1:$A$21"]);
  const classList = reopened.getWorksheet('Danh sách lớp');
  expect(classList.state).toBe('hidden');
  expect(classList.getColumn(1).values.filter(Boolean)).toEqual(expect.arrayContaining(extraNames));
  expect(classList.getColumn(1).values).not.toContain('Lớp trùng');
});

test('preserves legacy headers and reports invalid enrollment details', () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['Name', 'personal_email', 'Role'],
    ['Phụ huynh mẫu', 'parent@example.test', 'Phụ huynh'],
  ]), 'DanhSach');
  const [parent] = readAccountWorkbook(write(workbook));
  expect(accountEnrollment(parent, classes)).toEqual({
    displayName: 'Phụ huynh mẫu', personalEmail: 'parent@example.test', roles: ['parent'],
  });
  const student = { displayName: 'Học viên mẫu', roles: ['student'], personalEmail: 'student@example.test' };
  expect(() => accountEnrollment({ ...student, personalEmail: '' }, classes)).toThrow('Thiếu email cá nhân');
  expect(() => accountEnrollment({ ...student, birthDate: '31/02/2011' }, classes)).toThrow('Ngày sinh');
  expect(() => accountEnrollment({ ...student, className: 'Lớp chuyên tin' }, classes)).toThrow('Không tìm thấy lớp');
  expect(() => accountEnrollment({ ...student, className: classes[0].className }, [...classes, ...classes]))
    .toThrow('Có nhiều lớp cùng tên');
  expect(() => accountEnrollment({ ...parent, schoolName: 'THCS Mẫu' }, classes)).toThrow('vai trò Học sinh');
});

test('reads UTF-8 CSV headers and keeps phones as text', () => {
  const csv = Buffer.from('Họ Tên,Email cá nhân,Ngày sinh,Số điện thoại,Lớp học\r\nHọc viên mẫu,student@example.test,25/11/2011,0912345678,Lớp Chuyên Tin');
  const [row] = readAccountWorkbook(csv);
  const enrollment = accountEnrollment(row, classes);
  expect(enrollment.displayName).toBe('Học viên mẫu');
  expect(enrollment.personalEmail).toBe('student@example.test');
  expect(enrollment.studentProfile.phoneNumber).toBe('0912345678');
  expect(enrollment.studentClassId).toBe('class-1');
});
