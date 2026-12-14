/** @jest-environment node */
import ExcelJS from 'exceljs';
import { makeSheet, readSheet, applyGrades } from './capstoneGradeSheet';
const p = {
  key: 'project',
  title: 'Python',
  classId: 'class',
  hocPhan: 2,
  type: 'GROUP',
  teacherRubric: [
    {
      category: 'Code',
      items: [
        { criteria: 'Logic', maxPoints: 4 },
        { criteria: 'Test', maxPoints: 2 },
      ],
    },
    { category: 'Demo', items: [{ criteria: 'Trình bày', maxPoints: 4 }] },
  ],
};
const s = {
  key: 'sub',
  projectId: p.key,
  memberIds: ['a', 'b'],
  projectName: 'Web',
  memberAllocations: [{ studentId: 'a', score: 7 }],
};
const rows = [
  {
    groupName: 'Nhóm Web',
    key: 'group',
    members: [
      { key: 'a', displayName: 'An' },
      { key: 'b', displayName: 'Bình' },
    ],
    submission: s,
  },
  { key: 'c', studentName: 'Chi', targetStudentId: 'c' },
];
async function edit(props, roster, fn) {
  const b = new ExcelJS.Workbook();
  await b.xlsx.load(await makeSheet(props, roster, 'Lớp 1'));
  fn(b.worksheets[0]);
  return readSheet(await b.xlsx.writeBuffer(), props, roster);
}
test('grouped criteria, decimals, zero and feedback round trip without publishing', async () => {
  const result = await edit(p, rows, (w) => {
    expect(w.getCell('A8').text).toContain('Code');
    expect(w.getCell('A11').text).toContain('Demo');
    expect(w.getCell('A4').text).toContain('An, Bình');
    expect(w.getCell('D13').formula).toContain('SUM(D9:D12)');
    expect(w.getCell('D12').dataValidation.formulae).toEqual([0, 4]);
    expect(w.getCell('D9').protection.locked).toBe(false);
    w.getCell('D9').value = '3,5';
    w.getCell('D10').value = 0;
    w.getCell('D12').value = 4;
    w.getCell('A15').value = 'Tốt';
  });
  expect(result.errors).toEqual([]);
  const tx = { get: async (k) => ({ data: () => (k === 'project' ? p : s) }), update: jest.fn() };
  await applyGrades(tx, p.key, (k) => k, p, result.changes);
  expect(tx.update).toHaveBeenCalledWith('sub', {
    teacherScoreTotal: 7.5,
    rubricScores: { '0_0': 3.5, '0_1': 0, '1_0': 4 },
    teacherFeedback: 'Tốt',
    gradedAt: expect.any(String),
  });
  tx.get = async (k) => ({ data: () => (k === 'project' ? p : { ...s, teacherScoreTotal: 8 }) });
  await expect(applyGrades(tx, p.key, (k) => k, p, result.changes)).rejects.toThrow(/thay đổi/);
  expect(tx.update).toHaveBeenCalledTimes(1);
});
test.each([5, -1, 1, { formula: '2+2', result: 4 }])('reject invalid or incomplete grades %j', async (v) => {
  const r = await edit(p, rows, (w) => {
    w.getCell('D9').value = v;
  });
  expect(r.errors[0]).toContain('01 · Nhóm Web');
});
test('direct score, new comment, blanks and missing submission', async () => {
  const simple = { ...p, type: 'INDIVIDUAL', teacherRubric: [] };
  const list = [
    {
      key: 'a',
      targetStudentId: 'a',
      studentName: 'An',
      submission: { ...s, memberIds: ['a'], teacherScoreTotal: 8, teacherFeedback: 'Cũ' },
    },
    rows[1],
  ];
  const run = (fn) => edit(simple, list, fn);
  expect(
    (
      await run((w) => {
        w.getCell('D9').value = null;
        w.getCell('A12').value = '';
      })
    ).changes,
  ).toEqual([]);
  expect(
    (
      await run((w) => {
        w.getCell('D9').value = 0;
      })
    ).changes[0].patch,
  ).toEqual({ teacherScoreTotal: 0 });
  expect(
    (
      await run((w) => {
        w.getCell('A12').value = 'Mới';
      })
    ).changes[0].patch,
  ).toEqual({ teacherFeedback: 'Mới' });
  expect(
    (
      await run((w) => {
        w.workbook.worksheets[1].getCell('D9').value = 8;
      })
    ).errors[0],
  ).toContain('02 · Chi');
  await expect(readSheet(await makeSheet(simple, list, 'A'), { ...simple, key: 'wrong' }, list)).rejects.toThrow(
    /Mẫu/,
  );
});
test('portrait form stays four columns wide, binds each tab to its own submission', async () => {
  const roster = [
    rows[0],
    {
      ...rows[0],
      groupName: 'Nhóm / 2',
      key: 'g2',
      members: [{ key: 'c' }],
      submission: { ...s, key: 'sub2', memberIds: ['c'] },
    },
  ];
  const res = await edit(p, roster, (w) => {
    expect(w.pageSetup.orientation).toBe('portrait');
    expect(w.getColumn(5).hidden).toBe(true);
    expect(w.getCell('B9').value).toBe('Logic');
    expect(w.getCell('A15').protection.locked).toBe(false);
    w.workbook.worksheets[1].getCell('A15').value = 'Bài thứ hai';
  });
  expect(res.errors).toEqual([]);
  expect(res.changes[0].s.key).toBe('sub2');
  expect(res.changes[0].patch.teacherFeedback).toBe('Bài thứ hai');
});
test('reject moved criteria and dropped sheets', async () => {
  expect(
    (
      await edit(p, rows, (w) => {
        w.getCell('B9').value = 'Khác';
      })
    ).errors,
  ).toHaveLength(1);
  expect(
    (
      await edit(p, rows, (w) => {
        w.workbook.removeWorksheet(2);
      })
    ).errors,
  ).toHaveLength(1);
});
