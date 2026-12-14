import ExcelJS from 'exceljs';

const ensure = (ok, msg) => {
  if (!ok) throw new Error(msg);
};
const sum = (xs) => Number(xs.reduce((a, b) => a + b, 0).toFixed(10));
const stamp = (p) =>
  JSON.stringify([
    p.classId,
    p.hocPhan,
    p.type,
    (p.teacherRubric || []).map((g) => [g.category, g.items?.map((i) => [i.criteria, i.maxPoints])]),
    (p.groups || []).map((g) => [g.name, g.memberIds]),
  ]);
const version = (s) =>
  JSON.stringify([
    s.projectId,
    s.memberIds,
    s.studentId,
    s.submittedAt,
    s.projectName,
    s.gradedAt,
    s.teacherScoreTotal,
    s.teacherFeedback,
    Object.entries(s.rubricScores || {}).sort(),
    s.memberAllocations?.map((a) => [a.studentId, a.score]),
  ]);
const stale = 'Dữ liệu đã thay đổi. Hãy tải lại mẫu mới trước khi nhập điểm.';
const editable = (s) => s && !s.isPublished && !s.publishedAt;
function model(p, rows) {
  const items = (p.teacherRubric || []).flatMap((g, i) =>
    (g.items || []).map((c, j) => ({
      group: i,
      title: g.category,
      label: c.criteria,
      max: Number(c.maxPoints),
      key: i + '_' + j,
    })),
  );
  const rubric = items.length > 0;
  if (!rubric) items.push({ group: 0, title: 'Điểm đồ án', label: 'Điểm', max: 10 });
  ensure(
    items.every((i) => Number.isFinite(i.max) && i.max >= 0) && sum(items.map((i) => i.max)) > 0,
    'Kiểm tra lại điểm tối đa của tiêu chí.',
  );
  const total = 5 + items.length,
    note = total + Number(rubric),
    id = note + 1;
  const entries = rows.map((r) => {
    const s = r.submission;
    const ids = r.members?.map((m) => m.key) || [r.targetStudentId];
    const actual = s?.memberIds?.length ? s.memberIds : [s?.studentId];
    const valid =
      editable(s) &&
      s.projectId === p.key &&
      ids.length === actual.length &&
      ids.every((x) => actual.includes(x)) &&
      rows.filter((x) => x.submission?.key === s.key).length === 1;
    const info = [
      r.groupName || r.studentName || r.targetStudentId,
      r.members?.map((m) => m.displayName || m.key).join(', ') || r.email || '',
      s?.projectName || '',
      !s
        ? 'Chưa nộp'
        : !editable(s)
          ? 'Đã công bố'
          : !valid
            ? 'Kiểm tra nhóm'
            : s.teacherScoreTotal != null
              ? 'Đã chấm'
              : 'Đã nộp',
    ];
    const values = items.map((i) => (i.key ? s?.rubricScores?.[i.key] : s?.teacherScoreTotal));
    return { s, info, values, valid, token: JSON.stringify([r.key, s?.key, ids, s && version(s)]) };
  });
  return { items, rubric, total, note, id, entries };
}
const paint = (c, bg, fg = 'FFFFFF', bold = true, size = 10) => {
  c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + bg } };
  c.font = { name: 'Calibri', size, bold, color: { argb: 'FF' + fg } };
  c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  c.border = {
    right: { style: 'thin', color: { argb: 'FFDCE6F3' } },
    bottom: { style: 'thin', color: { argb: 'FFDCE6F3' } },
  };
};
function layout(items) {
  let row = 7;
  const groups = [],
    lines = [];
  items.forEach((item, i) => {
    if (i === 0 || items[i - 1].group !== item.group) groups.push({ row: ++row, title: item.title, limits: [] });
    groups[groups.length - 1].limits.push(item.max);
    lines.push(++row);
  });
  return { groups, lines, total: row + 1, feedback: row + 3 };
}
const identity = (p) => JSON.stringify(['CD2', p.key, stamp(p)]);
function height(text, width) {
  return Math.min(
    405,
    Math.max(
      26,
      8 +
        String(text)
          .split('\n')
          .reduce((n, s) => n + Math.max(1, Math.ceil(s.length / width)) * 17, 0),
    ),
  );
}
export async function makeSheet(p, rows, room) {
  const { items, entries } = model(p, rows);
  const { groups, lines, total, feedback } = layout(items);
  const book = new ExcelJS.Workbook();
  book.calcProperties.fullCalcOnLoad = true;
  for (const [index, { info, valid, values, token, s }] of entries.entries()) {
    const active = valid && p.status !== 'completed' && !p.publishedAt;
    const tab =
      String(index + 1).padStart(2, '0') +
      ' · ' +
      info[0]
        .replace(/[\\/:*?[\]]/g, ' ')
        .slice(0, 24)
        .replace(/'+$/, '');
    const w = book.addWorksheet(tab, {
      properties: { tabColor: { argb: active ? 'FF1660D6' : 'FF9BAFC5' } },
      views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
      pageSetup: {
        paperSize: 9,
        orientation: 'portrait',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        printArea: 'A1:D' + feedback,
        printTitlesRow: '1:3',
      },
    });
    [7, 60, 13, 14].forEach((width, i) => (w.getColumn(i + 1).width = width));
    w.getColumn(5).hidden = true;
    w.getCell('E1').value = identity(p);
    w.getCell('E2').value = token;
    function cell(n, i, value, bg, fg = '18345D', bold = false, size = 11, end = i) {
      if (end > i) w.mergeCells(n, i, n, end);
      const c = w.getCell(n, i);
      c.value = value;
      paint(c, bg, fg, bold, size);
      if (i === 2 || end > i) c.alignment = { ...c.alignment, horizontal: 'left', indent: 1 };
      return c;
    }
    function banner(n, text, bg, fg = 'FFFFFF', size = 11, h = height(text, 75)) {
      cell(n, 1, text, bg, fg, true, size, 4);
      w.getRow(n).height = h;
    }
    banner(
      1,
      'CODER’S DEN    /    CAMPUS       •       HỌC PHẦN ' + p.hocPhan + '       /       ' + room,
      '0C234B',
      'FFFFFF',
      10,
    );
    banner(2, p.title, '1656C4', 'FFFFFF', 14, height(p.title, 56) + 8);
    cell(3, 1, info[0], 'E5EEFF', '12346A', true, 12, 2);
    cell(3, 3, info[3], 'E5EEFF', '12346A', true, 10, 4);
    w.getRow(3).height = height(info[0], 48) + 4;
    banner(
      4,
      (p.type === 'GROUP' ? 'Thành viên  ·  ' : 'Học viên  ·  ') + (info[1] || info[0]),
      'F3F7FE',
      '385474',
      10,
    );
    banner(5, 'Bài nộp  ·  ' + (info[2] || '—'), 'F3F7FE', '385474', 10);
    banner(
      6,
      active
        ? 'Nhập điểm vào ô xanh nhạt. Điền đủ tiêu chí để xem tổng điểm.'
        : 'Chỉ xem  ·  ' + (info[3] === 'Chưa nộp' ? 'Chưa có bài nộp để chấm.' : info[3]),
      active ? 'DEF5FF' : 'FFF3DB',
      active ? '135491' : '89500B',
      10,
    );
    ['STT', 'Tiêu chí đánh giá', 'Tối đa', 'Điểm chấm'].forEach((label, i) =>
      cell(7, i + 1, label, '203958', 'FFFFFF', true, 10),
    );
    w.getRow(7).height = 27;
    groups.forEach(({ row, title, limits }, i) => {
      const bg = i % 2 ? '087A80' : '2157AB';
      cell(row, 1, title, bg, 'FFFFFF', true, 11, 2);
      cell(row, 3, sum(limits), bg, 'FFFFFF', true);
      cell(row, 4, '', bg);
      w.getRow(row).height = height(title, 53);
    });
    const field = active ? 'DDF1FF' : 'EDF1F7';
    items.forEach(({ max, label }, i) => {
      const n = lines[i],
        bg = i % 2 ? 'F5F8FD' : 'FFFFFF';
      w.getRow(n).height = height(label, 47);
      cell(n, 1, i + 1, bg, '637893', false, 10);
      cell(n, 2, label, bg);
      cell(n, 3, max, bg, '385474', true);
      const c = cell(n, 4, values[i] ?? null, field, '114CB5', true, 12);
      if (active) {
        c.protection = { locked: false };
        c.dataValidation = {
          type: 'decimal',
          operator: 'between',
          formulae: [0, max],
          allowBlank: true,
          showErrorMessage: true,
          errorTitle: 'Điểm không hợp lệ',
          error: 'Nhập điểm từ 0 đến ' + max,
        };
      }
    });
    const range = 'D' + lines[0] + ':D' + (total - 1);
    cell(total, 1, 'TỔNG ĐIỂM', 'DAF5EC', '095E52', true, 12, 2);
    cell(total, 3, sum(items.map((i) => i.max)), 'DAF5EC', '095E52', true, 12);
    cell(
      total,
      4,
      {
        formula: 'IF(COUNT(' + range + ')=' + items.length + ',ROUND(SUM(' + range + '),10),"")',
        result: values.every(Number.isFinite) ? sum(values) : '',
      },
      'DAF5EC',
      '095E52',
      true,
      13,
    );
    w.getRow(total).height = 34;
    banner(feedback - 1, 'Nhận xét đồ án', '203958');
    const note = cell(feedback, 1, s?.teacherFeedback || null, field, '114CB5', false, 11, 4);
    note.alignment = { ...note.alignment, vertical: 'top' };
    if (active) note.protection = { locked: false };
    w.getRow(feedback).height = Math.max(82, height(s?.teacherFeedback || '', 72));
    await w.protect('', { selectUnlockedCells: true, selectLockedCells: true });
  }
  return book.xlsx.writeBuffer();
}
function legacyHeaders(p, items, rubric, total, note, id) {
  const w = new ExcelJS.Workbook().addWorksheet('Chấm đồ án');
  w.getCell(1, id).value = JSON.stringify(['CD1', p.key, stamp(p)]);
  function band(row, a, b, label, bg, fg, size) {
    if (b > a) w.mergeCells(row, a, row, b);
    const c = w.getCell(row, a);
    c.value = label;
    paint(c, bg, fg, true, size);
  }
  band(4, 1, 4, 'BÀI NỘP     /     ' + (p.type === 'GROUP' ? 'ĐIỂM CHUNG CỦA NHÓM' : 'CÁ NHÂN'), '203958');
  for (let i = 0; i < items.length;) {
    let j = i + 1;
    while (items[j]?.group === items[i].group) j++;
    band(
      4,
      i + 5,
      j + 4,
      items[i].title + '   •   ' + sum(items.slice(i, j).map((x) => x.max)) + ' đ',
      items[i].group % 2 ? '087A80' : '2059BF',
    );
    i = j;
  }
  band(4, total, note, 'ĐÁNH GIÁ', '203958');
  const labels = [
    p.type === 'GROUP' ? 'Nhóm' : 'Học viên',
    p.type === 'GROUP' ? 'Thành viên' : 'Email',
    'Tên đồ án',
    'Trạng thái',
    ...items.map((i) => i.label),
    ...(rubric ? ['Tổng điểm'] : []),
    'Nhận xét đồ án',
  ];
  labels.forEach((label, k) => {
    const i = k + 1;
    band(5, i, i, label, 'E1EBFB', '16375D');
    band(
      6,
      i,
      i,
      items[k - 4]
        ? '0 – ' + items[k - 4].max
        : rubric && i === total
          ? 'Tối đa ' + sum(items.map((x) => x.max))
          : i === note
            ? 'Không bắt buộc'
            : '',
      'F2F6FD',
      '395678',
    );
    w.getRow(5).height = Math.max(w.getRow(5).height, Math.ceil(label.length / 16) * 17);
  });
  return w;
}
export async function readSheet(buffer, p, rows) {
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(buffer);
  } catch {
    throw new Error('Không đọc được file. Hãy dùng mẫu .xlsx tải từ đồ án này.');
  }
  const { items, rubric, total, note, id, entries } = model(p, rows);
  const byToken = new Map(entries.map((e) => [e.token, e]));
  const changes = [],
    errors = [];
  const vertical = book.worksheets[0]?.getCell('E1').value?.startsWith?.('["CD2",');
  function check(token, infoCells, scoreCells, commentCell, n) {
    try {
      const e = byToken.get(token);
      ensure(e, 'Trùng bài, sai mã hoặc dữ liệu đã thay đổi. Hãy tải mẫu mới.');
      byToken.delete(token);
      const { info, s, valid, values } = e;
      ensure(
        info.every((v, i) => v === (infoCells[i].value ?? '')),
        'Thông tin bài nộp đã thay đổi.',
      );
      const scores = items.map((item, i) => {
        const c = scoreCells[i],
          v = c.value;
        if (v == null || String(v).trim() === '') return values[i];
        const x =
          typeof v === 'number'
            ? v
            : typeof v === 'string' && /^\d+([.,]\d+)?$/.test(v.trim())
              ? Number(v.replace(',', '.'))
              : NaN;
        ensure(x >= 0 && x <= item.max, c.address + ' · ' + item.label + ' cần điểm từ 0 đến ' + item.max);
        return x;
      });
      const comment = commentCell.value ?? '';
      ensure(typeof comment === 'string', 'Nhận xét phải là văn bản.');
      const patch = {};
      const detail = [];
      if (scores.some((x, i) => x !== values[i])) {
        ensure(scores.every(Number.isFinite), 'Cần nhập đủ điểm cho từng tiêu chí.');
        patch.teacherScoreTotal = sum(scores);
        if (rubric) patch.rubricScores = Object.fromEntries(items.map((item, i) => [item.key, scores[i]]));
        items.forEach((item, i) => {
          if (scores[i] !== values[i])
            detail.push(item.title + ' / ' + item.label + ' · ' + (values[i] ?? '—') + ' → ' + scores[i]);
        });
      }
      if (comment.trim() && comment !== (s?.teacherFeedback || '')) patch.teacherFeedback = comment.trim();
      if (Object.keys(patch).length) {
        ensure(valid, 'Chỉ nhập cho bài đã nộp, đúng thành viên và chưa công bố.');
        changes.push({ s, patch, detail, name: info[0], members: info[1], line: n });
      }
    } catch (err) {
      errors.push(n + ' · ' + err.message);
    }
  }
  if (vertical) {
    const { groups, lines, feedback } = layout(items);
    for (const sheet of book.worksheets) {
      ensure(
        sheet.getCell('E1').value === identity(p),
        'Mẫu không đúng đồ án hoặc tiêu chí đã thay đổi. Hãy tải mẫu mới.',
      );
      const token = sheet.getCell('E2').value;
      const e = byToken.get(token);
      if (!e) {
        errors.push(sheet.name + ' · Trùng bài hoặc dữ liệu đã thay đổi. Hãy tải mẫu mới.');
        continue;
      }
      const info = [sheet.getCell('A3'), sheet.getCell('A4'), sheet.getCell('A5'), sheet.getCell('C3')];
      const [name, member, work] = e.info;
      if (
        info[1].value !== (p.type === 'GROUP' ? 'Thành viên  ·  ' : 'Học viên  ·  ') + (member || name) ||
        info[2].value !== 'Bài nộp  ·  ' + (work || '—') ||
        groups.some((g) => sheet.getCell(g.row, 1).value !== g.title) ||
        items.some(
          (item, i) =>
            sheet.getCell(lines[i], 2).value !== item.label || sheet.getCell(lines[i], 3).value !== item.max,
        ) ||
        sheet.getCell(feedback - 1, 1).value !== 'Nhận xét đồ án'
      ) {
        errors.push(sheet.name + ' · Thông tin hoặc tiêu chí đã thay đổi. Hãy tải mẫu mới.');
        continue;
      }
      check(
        token,
        [info[0], { value: member }, { value: work }, info[3]],
        lines.map((n) => sheet.getCell(n, 4)),
        sheet.getCell(feedback, 1),
        sheet.name,
      );
    }
  } else {
    const w = book.getWorksheet('Chấm đồ án');
    const template = legacyHeaders(p, items, rubric, total, note, id);
    ensure(
      w && w.getCell(1, id).value === template.getCell(1, id).value,
      'Mẫu không đúng đồ án hoặc tiêu chí đã thay đổi. Hãy tải mẫu mới.',
    );
    for (let n = 4; n <= 6; n++)
      for (let i = 1; i <= note; i++)
        ensure(
          (w.getCell(n, i).value ?? '') === (template.getCell(n, i).value ?? ''),
          'Tiêu đề cột đã thay đổi. Hãy tải mẫu mới.',
        );
    w.eachRow((row, n) => {
      if (n > 6 && row.hasValues)
        check(
          row.getCell(id).value,
          [1, 2, 3, 4].map((i) => row.getCell(i)),
          items.map((_, i) => row.getCell(i + 5)),
          row.getCell(note),
          'Dòng ' + n,
        );
    });
  }
  if (!errors.length && byToken.size) errors.push('Thiếu dòng trong danh sách. Hãy dùng mẫu đầy đủ.');
  return { changes, errors };
}
export async function applyGrades(tx, projectRef, subRef, p, changes) {
  const current = (await tx.get(projectRef)).data();
  ensure(current && current.status !== 'completed' && !current.publishedAt && stamp(current) === stamp(p), stale);
  const refs = changes.map(({ s }) => subRef(s.key));
  const docs = await Promise.all(refs.map((ref) => tx.get(ref)));
  const gradedAt = new Date().toISOString();
  docs.forEach((doc, i) => {
    const data = doc.data();
    ensure(editable(data) && data.projectId === p.key && version(data) === version(changes[i].s), stale);
  });
  changes.forEach(({ patch }, i) =>
    tx.update(refs[i], patch.teacherScoreTotal != null ? { ...patch, gradedAt } : patch),
  );
}
