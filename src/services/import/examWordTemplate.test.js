import { buildWordPaperTemplate } from './examWordTemplate';
import { parseExamHtml } from './docxExam';

test('the downloadable Word template opens as a document and imports each configured section', async () => {
  global.TextDecoder = require('util').TextDecoder;
  const mammoth = require('mammoth');
  const buffer = await buildWordPaperTemplate('mc_essay_code_file_link', 'M07', 'nodebuffer');
  const { value } = await mammoth.convertToHtml({ buffer });
  const { papers } = parseExamHtml(value, { variants: true });
  expect(papers).toHaveLength(1);
  expect(papers[0].code).toBe('M07');
  expect(papers[0].questions.map(question => question.type)).toEqual(['mc', 'essay', 'code']);
  expect(papers[0].questions[0].correctAnswer).toBe('A');
  expect(papers[0].instructions[0].text).toContain('Nộp sản phẩm');
});
