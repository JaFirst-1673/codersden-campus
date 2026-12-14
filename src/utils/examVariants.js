import * as XLSX from 'xlsx';
import { formatParts } from '../services/proctoring/examFormats';

const sheets = [
  { name: 'TracNghiem', part: 'mc', field: 'mcQuestions', columns: ['Câu hỏi', 'A', 'B', 'C', 'D', 'E', 'Đáp án', 'Giải thích'],
    example: ['Trong Python, hàm nào hiển thị văn bản?', 'print()', 'input()', 'int()', 'type()', '', 'A', 'print() hiển thị văn bản.'] },
  { name: 'TuLuan', part: 'essay', field: 'essayQuestions', columns: ['Câu hỏi'],
    example: ['Giải thích sự khác nhau giữa biến và hằng số.'] },
  { name: 'LapTrinh', part: 'code', field: 'codeProblems', columns: ['Tiêu đề', 'Yêu cầu'],
    example: ['Tính tổng', 'Viết hàm nhận hai số nguyên và trả về tổng của chúng.'] },
];
const instructionSheet = 'HuongDanDe';
const instructionHeader = 'Nội dung hướng dẫn học viên';
const letters = ['A', 'B', 'C', 'D', 'E'];

function questionSheets(format) {
  const parts = formatParts(format);
  return sheets.filter(sheet => parts.includes(sheet.part) || (sheet.part === 'mc' && parts.includes('hkico')));
}

export function downloadPaperTemplate(format) {
  const book = XLSX.utils.book_new();
  for (const sheet of questionSheets(format)) {
    const worksheet = XLSX.utils.aoa_to_sheet([sheet.columns, sheet.example]);
    worksheet['!cols'] = sheet.columns.map((_, i) => ({ wch: i === 0 ? 55 : 21 }));
    XLSX.utils.book_append_sheet(book, worksheet, sheet.name);
  }
  const instructions = XLSX.utils.aoa_to_sheet([[instructionHeader], ['Đọc kỹ yêu cầu trước khi làm bài.']]);
  instructions['!cols'] = [{ wch: 75 }];
  XLSX.utils.book_append_sheet(book, instructions, instructionSheet);
  const guide = XLSX.utils.aoa_to_sheet([
    ['Cách nhập đề'],
    ['Mỗi file là nội dung của một mã đề. Thay các dòng ví dụ bằng nội dung của bạn.'],
    ['Giữ nguyên tên trang tính và tiêu đề cột. Mỗi dòng dữ liệu là một câu hỏi.'],
    ['Trắc nghiệm cần ít nhất hai lựa chọn. Đáp án là một chữ A–E tương ứng với lựa chọn có nội dung.'],
    ['Mỗi dòng trong HuongDanDe là một đoạn văn. Bắt buộc có hướng dẫn nếu đề có phần nộp file hoặc link.'],
    ['Thời gian, thang điểm và loại câu hỏi lấy từ phần Thiết lập bài thi.'],
  ]);
  guide['!cols'] = [{ wch: 100 }];
  XLSX.utils.book_append_sheet(book, guide, 'CachNhap');
  XLSX.writeFile(book, 'Mau_ma_de_thi.xlsx');
}

function rows(book, name, columns, required) {
  if (!book.Sheets[name]) {
    if (required) throw new Error(`Thiếu trang tính ${name}. Hãy dùng file mẫu của định dạng hiện tại.`);
    return [];
  }
  const data = XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: '', blankrows: true, raw: false });
  if (!columns.every((column, index) => String(data[0]?.[index]).trim() === column)) {
    throw new Error(`Trang ${name} sai tiêu đề cột. Hãy đối chiếu với file mẫu.`);
  }
  return data.slice(1).map((cells, index) => ({
    cells: columns.map((_, column) => String(cells[column] ?? '').trim()),
    line: index + 2,
  })).filter(row => row.cells.some(Boolean));
}

function parseQuestion(sheet, { cells, line }) {
  const fail = reason => { throw new Error(`${sheet.name}, dòng ${line}: ${reason}`); };
  if (!cells[0]) fail('Thiếu nội dung câu hỏi hoặc tiêu đề.');
  if (sheet.part === 'essay') return { prompt: textParagraph(cells[0]) };
  if (sheet.part === 'code') {
    if (!cells[1]) fail('Thiếu yêu cầu lập trình.');
    return { title: cells[0], description: textParagraph(cells[1]) };
  }
  const options = cells.slice(1, 6);
  const correctAnswer = cells[6].toUpperCase();
  if (options.filter(Boolean).length < 2) fail('Cần ít nhất hai lựa chọn.');
  if (!letters.includes(correctAnswer) || !options[letters.indexOf(correctAnswer)]) fail('Đáp án phải là một lựa chọn có nội dung (A–E).');
  return {
    questionText: textParagraph(cells[0]),
    ...Object.fromEntries(letters.map((letter, index) => [`option${letter}`, options[index]])),
    correctAnswer,
    explanation: cells[7] ? textParagraph(cells[7]) : '',
  };
}

export function textParagraph(text) {
  const escaped = text.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]));
  return `<p>${escaped.replace(/\r?\n/g, '<br>')}</p>`;
}

function hasText(value) {
  return typeof value === 'string' && Boolean(value.replace(/<[^>]+>|&nbsp;|&#160;/gi, '').trim());
}

function hasInstructions(content) {
  return hasText(content) || /<img\b[^>]*\bsrc=["']https:\/\//i.test(content || '');
}

export function hasVariantContent(paper) {
  return Boolean(paper && (hasInstructions(paper.content) || paper.promptPdf?.pages?.length
    || paper.mcQuestions?.length || paper.essayQuestions?.length || paper.codeProblems?.length));
}

export function validateVariant(paper, format, { importing = false } = {}) {
  const expected = questionSheets(format);
  const missing = expected.find(sheet => !paper[sheet.field]?.length);
  if (missing) throw new Error(`Mã ${paper.code} thiếu câu hỏi ở phần ${missing.name}.`);
  const extra = sheets.find(sheet => !expected.includes(sheet) && paper[sheet.field]?.length);
  if (extra) throw new Error(`Mã ${paper.code} có phần ${extra.name} ngoài định dạng đã chọn.`);
  const count = sheets.reduce((total, sheet) => total + (paper[sheet.field]?.length || 0), 0);
  if (count > 200) throw new Error(`Mã ${paper.code} vượt quá 200 câu.`);
  for (const sheet of expected) {
    for (const [index, question] of paper[sheet.field].entries()) {
      const label = `Mã ${paper.code}, ${sheet.name} câu ${index + 1}`;
      if (!question) throw new Error(`${label}: cần nội dung hoặc ảnh đề.`);
      const prompt = question.questionText || question.prompt || question.description;
      if (!hasText(prompt) && !question.questionImages?.length) throw new Error(`${label}: cần nội dung hoặc ảnh đề.`);
      if (sheet.part === 'mc') {
        const options = letters.filter(letter => question[`option${letter}`]?.trim() || question.optionImages?.[letter]?.length);
        if (options.length < 2 || !options.includes(question.correctAnswer)) {
          throw new Error(`${label}: cần ít nhất hai phương án và đáp án đúng phải có chữ hoặc ảnh.`);
        }
      }
    }
  }
  if (!importing && formatParts(format).some(part => part.startsWith('file_')) &&
    !hasInstructions(paper.content) && !(paper.promptPdf?.status === 'ready' && paper.promptPdf.pages?.length)) {
    throw new Error(`Mã ${paper.code} cần hướng dẫn nộp bài hoặc đề PDF.`);
  }
}

export async function readVariantWorkbook(file, format, code) {
  if (file.size > 1024 * 1024) throw new Error('File Excel của mỗi mã đề tối đa 1 MB.');
  const book = XLSX.read(await file.arrayBuffer(), { type: 'array', sheetRows: 203 });
  const paper = { code, fileName: file.name, mcQuestions: [], essayQuestions: [], codeProblems: [], content: '' };
  const expected = questionSheets(format);
  for (const sheet of sheets) {
    paper[sheet.field] = rows(book, sheet.name, sheet.columns, expected.includes(sheet)).map(row => parseQuestion(sheet, row));
  }
  paper.content = rows(book, instructionSheet, [instructionHeader], false)
    .map(({ cells }) => textParagraph(cells[0])).join('');
  validateVariant(paper, format, { importing: true });
  return paper;
}

function shuffle(items) {
  const randomized = [...items];
  for (let index = randomized.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [randomized[index], randomized[swap]] = [randomized[swap], randomized[index]];
  }
  return randomized;
}

export function distributePapers(studentIds, codes, distribution) {
  const students = [...new Set(studentIds)];
  if (!students.length || codes.length < 2) throw new Error('Cần chọn lớp có học viên và tạo ít nhất 2 mã đề.');
  if (distribution === 'unique' && students.length > codes.length) {
    throw new Error(`Cần ít nhất ${students.length} mã để mỗi học viên có một đề riêng.`);
  }
  const shuffledCodes = shuffle(codes);
  return Object.fromEntries(shuffle(students).map((id, index) => [id, shuffledCodes[index % shuffledCodes.length]]));
}

export function selectExamVariant(exam, code, notices) {
  if (exam?.paperMode !== 'multiple') return { ...exam, questionNotices: notices || exam?.questionNotices || {} };
  const paper = exam.paperVariants?.find(variant => variant.code === code);
  return {
    ...exam, paperCode: paper?.code, content: paper?.content || '', promptPdf: paper?.promptPdf || null,
    mcQuestions: paper?.mcQuestions || [], essayQuestions: paper?.essayQuestions || [], codeProblems: paper?.codeProblems || [],
    questionNotices: exam.paperQuestionNotices?.[code] || {},
  };
}

export function mergeWordVariants(current, imported) {
  const incomingCodes = new Set(imported.map(paper => paper.code));
  const next = [...current];
  for (const paper of imported) {
    const existing = next.findIndex(item => item.code === paper.code);
    if (existing !== -1) {
      const fields = ['mcQuestions', 'essayQuestions', 'codeProblems'];
      const filled = Object.fromEntries(fields.filter(field => paper[field].length).map(field => [field, paper[field]]));
      next[existing] = { ...next[existing], ...filled, fileName: paper.fileName, ...(paper.content ? { content: paper.content } : {}) };
      continue;
    }
    const blank = next.findIndex(item => !incomingCodes.has(item.code) && !hasVariantContent(item));
    if (blank < 0) next.push(paper);
    else next[blank] = paper;
  }
  if (next.length > 100) throw new Error('Mỗi bài thi dùng tối đa 100 mã đề.');
  return next;
}
