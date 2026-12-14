import * as XLSX from 'xlsx';

const headers = ['Họ Tên', 'Email cá nhân', 'Vai trò', 'Ngày sinh', 'Số điện thoại', 'Trường đang học', 'Lớp học', 'Ngày bắt đầu học'];
const exampleName = '[MẪU] Nguyễn Văn An';
const roleAliases = new Map([
  ['học sinh', 'student'],
  ['học viên', 'student'],
  ['phụ huynh', 'parent'],
]);
const clean = value => String(value ?? '').trim();
const headerKey = value => clean(value).normalize('NFC').toLowerCase();
export const classNameKey = value => clean(value).normalize('NFC');

function readAccountDate(value, date1904, label = 'Ngày sinh') {
  if (value === undefined || clean(value) === '') return '';
  let year, month, day;
  if (typeof value === 'number') {
    const date = XLSX.SSF.parse_date_code(value, { date1904 });
    ({ y: year, m: month, d: day } = date || {});
  } else {
    const input = clean(value);
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
    const vietnamese = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(input);
    if (iso) [, year, month, day] = iso;
    if (vietnamese) [, day, month, year] = vietnamese;
  }
  const isoDate = [year, month, day].map((part, index) => String(part).padStart(index ? 2 : 4, '0')).join('-');
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (!year || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate) {
    throw new Error(`${label} không hợp lệ. Dùng DD/MM/YYYY hoặc ô ngày của Excel.`);
  }
  return isoDate;
}

export function accountEnrollment(row, classes) {
  const { roles, phoneNumber = '', schoolName = '' } = row;
  const className = classNameKey(row.className);
  const hasClass = Boolean(className || row.studentClassId);
  if (!roles.length || !row.displayName) throw new Error('Thiếu họ tên hoặc vai trò.');
  const personalEmail = clean(row.personalEmail);
  if (!personalEmail) throw new Error('Thiếu email cá nhân dùng để đăng nhập.');
  if (!roles.includes('student') && (row.birthDate || phoneNumber || schoolName || hasClass)) {
    throw new Error('Ngày sinh, số điện thoại, trường và lớp học cần vai trò Học sinh.');
  }
  if (clean(row.studentEnrollmentDate) && (!roles.includes('student') || !hasClass)) {
    throw new Error('Ngày bắt đầu học cần vai trò Học sinh và tên lớp.');
  }
  const classFields = {};
  if (className) {
    const matching = classes.filter(item => classNameKey(item.className || item.name) === className);
    if (!matching.length) throw new Error(`Không tìm thấy lớp “${className}”.`);
    if (matching.length > 1) throw new Error(`Có nhiều lớp cùng tên “${className}”. Hãy chọn lớp khi tạo tài khoản lẻ.`);
    classFields.studentClassId = matching[0].key;
    classFields.studentClassName = className;
  }
  if (row.studentClassId) classFields.studentClassId = row.studentClassId;
  if (hasClass && clean(row.studentEnrollmentDate)) {
    classFields.studentEnrollmentDate = readAccountDate(row.studentEnrollmentDate, row.date1904, 'Ngày bắt đầu học');
  }
  return {
    personalEmail,
    displayName: row.displayName,
    roles,
    ...(roles.includes('student') ? {
      studentProfile: { birthDate: readAccountDate(row.birthDate, row.date1904), phoneNumber, schoolName },
      ...classFields,
    } : {}),
  };
}

export function readAccountWorkbook(buffer) {
  const workbook = XLSX.read(buffer, { type: 'array', raw: true, codepage: 65001 });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet?.['!ref']) return [];
  const range = XLSX.utils.decode_range(sheet['!ref']);
  const phoneHeaders = ['số điện thoại', 'phonenumber', 'phone'];
  const phoneColumns = new Map();
  for (let column = range.s.c; column <= range.e.c; column += 1) {
    const header = headerKey(sheet[XLSX.utils.encode_cell({ r: range.s.r, c: column })]?.v);
    if (phoneHeaders.includes(header)) phoneColumns.set(header, column);
  }
  return XLSX.utils.sheet_to_json(sheet).flatMap(row => {
    const fields = Object.fromEntries(Object.entries(row).map(([key, value]) => [headerKey(key), value]));
    const get = (...keys) => keys.map(key => fields[headerKey(key)]).find(value => clean(value) !== '');
    if (Object.values(fields).every(value => clean(value) === '')) return [];
    const displayName = clean(get('Họ Tên', 'Họ và tên', 'name', 'displayName'));
    if (headerKey(displayName) === headerKey(exampleName)) return [];
    const roles = clean(get('Vai trò', 'role', 'roles') ?? 'student').split(',')
      .map(headerKey).filter(Boolean).map(role => roleAliases.get(role) || role);
    const phoneHeader = phoneHeaders.find(key => clean(fields[key]) !== '');
    const phone = fields[phoneHeader];
    const phoneColumn = phoneColumns.get(phoneHeader);
    const formattedPhone = typeof phone === 'number' && phoneColumn !== undefined
      ? sheet[XLSX.utils.encode_cell({ r: row.__rowNum__, c: phoneColumn })]?.w : '';
    return [{
      row: row.__rowNum__ + 1,
      displayName,
      roles,
      personalEmail: clean(get('Email cá nhân', 'personalEmail', 'personal_email')),
      birthDate: get('Ngày sinh', 'birthDate'),
      date1904: Boolean(workbook.Workbook?.WBProps?.date1904),
      phoneNumber: clean(/^\+?\d+$/.test(formattedPhone || '') ? formattedPhone : phone),
      schoolName: clean(get('Trường đang học', 'schoolName')),
      className: clean(get('Lớp học', 'className')),
      studentEnrollmentDate: get('Ngày bắt đầu học', 'studentEnrollmentDate'),
    }];
  });
}

export async function createAccountWorkbook(classes) {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Danh sách', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = headers.map((header, index) => ({ header, width: [27, 34, 18, 16, 18, 30, 42, 21][index] }));
  sheet.getRow(1).font = { bold: true };
  sheet.getColumn('D').numFmt = 'dd/mm/yyyy';
  sheet.getColumn('E').numFmt = '@';
  sheet.getColumn('H').numFmt = 'dd/mm/yyyy';

  const nameCounts = new Map();
  for (const classroom of classes) {
    const name = classNameKey(classroom.className || classroom.name);
    if (name) nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
  }
  const names = [...nameCounts.keys()].filter(name => nameCounts.get(name) === 1).sort((a, b) => a.localeCompare(b, 'vi'));
  sheet.addRow([exampleName, 'nguyenvanan@example.com', 'Học sinh', new Date(Date.UTC(2011, 10, 25)),
    '0900000000', 'THCS Minh Họa', names[0] || '']);

  const listValidation = (range, formula, error) => sheet.dataValidations.add(range, {
    type: 'list', allowBlank: true, formulae: [formula], showErrorMessage: true, errorStyle: 'stop', error,
  });
  listValidation('C3:C501', '"Học sinh,Phụ huynh"', 'Chọn Học sinh hoặc Phụ huynh trong danh sách.');
  if (names.length) {
    const classList = workbook.addWorksheet('Danh sách lớp', { state: 'hidden' });
    classList.addRows(names.map(name => [name]));
    workbook.definedNames.add(`'${classList.name}'!$A$1:$A$${names.length}`, 'DanhSachLop');
    listValidation('G3:G501', 'DanhSachLop', 'Chọn tên lớp trong danh sách hoặc để trống.');
  }

  const guide = workbook.addWorksheet('Hướng dẫn');
  guide.addRows([
    ['Cột', 'Cách điền vào trang Danh sách'],
    ['Dòng [MẪU]', 'Điền dữ liệu thật từ dòng 3. Hệ thống tự bỏ qua dòng có tên mẫu.'],
    ['Họ Tên', 'Mỗi tài khoản một dòng.'],
    ['Email cá nhân', 'Bắt buộc. Người dùng sẽ đăng nhập và nhận thông tin khôi phục mật khẩu bằng email này.'],
    ['Vai trò', 'Chọn Học sinh hoặc Phụ huynh. Để trống sẽ lấy vai trò Học sinh.'],
    ['Ngày sinh', 'Nhập theo DD/MM/YYYY, ví dụ 25/11/2011.'],
    ['Số điện thoại', 'Giữ định dạng văn bản để lưu số 0 ở đầu.'],
    ['Trường đang học', 'Nhập tự do tên trường của học sinh.'],
    ['Lớp học', names.length ? 'Chọn lớp của học sinh. Danh sách lấy theo hệ thống lúc tải file.'
      : 'Hiện chưa có tên lớp duy nhất để chọn. Có thể để trống cột này.'],
    ['Ngày bắt đầu học', 'Nhập theo DD/MM/YYYY khi có lớp. Để trống sẽ dùng ngày thêm vào lớp.'],
    ...(names.length < nameCounts.size ? [['Lớp trùng tên', 'Với lớp trùng tên, hãy chọn lớp khi tạo tài khoản lẻ.']] : []),
  ]);
  guide.getColumn(1).width = 21;
  guide.getColumn(2).width = 96;
  guide.getRow(1).font = { bold: true };
  return workbook;
}
