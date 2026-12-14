import * as XLSX from 'xlsx';
import { distributePapers, readVariantWorkbook } from './examVariants';

test('assigns 12 students to four papers with exactly three on each', () => {
  const students = Array.from({ length: 12 }, (_, i) => `s${i}`);
  const codes = ['M01', 'M02', 'M03', 'M04'];
  const assigned = distributePapers(students, codes, 'balanced');
  expect(Object.keys(assigned).sort()).toEqual(students.sort());
  for (const code of codes) expect(Object.values(assigned).filter(value => value === code)).toHaveLength(3);
  expect(() => distributePapers(students, codes, 'unique')).toThrow('12 mã');
  expect(new Set(Object.values(distributePapers(students.slice(0, 4), codes, 'unique'))).size).toBe(4);
});

function workbook(answer) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['Câu hỏi', 'A', 'B', 'C', 'D', 'E', 'Đáp án', 'Giải thích'],
    ['Hai cộng hai?', '3', '4', '', '', '', answer, '2 + 2 = 4'],
  ]), 'TracNghiem');
  const buffer = XLSX.write(book, { bookType: 'xlsx', type: 'array' });
  return { name: 'M02.xlsx', size: buffer.byteLength, arrayBuffer: async () => buffer };
}

test('imports the correct answer and rejects a row with an empty answer option', async () => {
  const paper = await readVariantWorkbook(workbook('B'), 'mc', 'M02');
  expect(paper).toMatchObject({ code: 'M02', mcQuestions: [{ optionB: '4', correctAnswer: 'B' }] });
  await expect(readVariantWorkbook(workbook('D'), 'mc', 'M02')).rejects.toThrow('TracNghiem, dòng 2');
});

test('fills an empty code slot and preserves non-imported sections of the matching paper', () => {
  const { mergeWordVariants } = require('./examVariants');
  const source = [
    { code: 'M01', essayQuestions: [{ prompt: 'Keep' }], mcQuestions: [{ questionText: 'Replace' }] },
    { code: 'M02' },
  ];
  const first = { code: 'M01', mcQuestions: [{ questionText: 'New' }], essayQuestions: [], codeProblems: [] };
  const next = mergeWordVariants(source, [first, { ...first, code: '104' }]);
  expect(next.map(paper => paper.code)).toEqual(['M01', '104']);
  expect(next[0].mcQuestions[0].questionText).toBe('New');
  expect(next[0].essayQuestions[0].prompt).toBe('Keep');
});
